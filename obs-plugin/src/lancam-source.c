/*
 * "iPhone (LanCam)" source: connects to the LanCam app over TCP, decodes the H.264 stream with
 * FFmpeg and hands frames and PCM audio straight to OBS. Protocol: docs/protocol.md.
 *
 * Two threads per source:
 * - network: finds the phone (Bonjour or a fixed IP), reads messages, outputs audio, queues video;
 * - decode: decodes queued access units and outputs frames.
 * Latency before smoothness: when the decoder falls behind it drops the queue and asks the
 * phone for a keyframe instead of drifting late.
 */

#include <winsock2.h>
#include <ws2tcpip.h>
#include <mstcpip.h>
#include <windows.h>

#include <stdio.h>
#include <string.h>

#include <obs-module.h>
#include <util/platform.h>

#include <libavcodec/avcodec.h>
#include <libavutil/buffer.h>
#include <libavutil/cpu.h>
#include <libavutil/frame.h>
#include <libavutil/pixfmt.h>

#include "discovery.h"
#include "lancam.h"

#define T(s) obs_module_text(s)

#define MAGIC 0x4C43
#define HEADER_SIZE 16
#define MAX_PAYLOAD (16 * 1024 * 1024)
#define MSG_HELLO 0x01
#define MSG_VIDEO 0x02
#define MSG_AUDIO 0x03
#define MSG_REQUEST_KEYFRAME 0x10
#define FLAG_KEYFRAME 0x01

#define DEFAULT_PORT 8547
#define MAX_QUEUED_FRAMES 6
#define CONNECT_TIMEOUT_MS 3000
#define RECV_TIMEOUT_MS 1500 /* even without audio this allows 45 missing frames at 30 fps */
#define QUICK_RETRY_MS 250
#define RETRY_MS 1000
#define KEYFRAME_REQUEST_GAP_NS 300000000ULL
#define OFFSET_WINDOW_NS 4000000000ULL
#define STATS_PERIOD_NS 10000000000ULL

struct packet {
	AVBufferRef *buf; /* ownership moves from recv to the queue, then into AVPacket */
	uint64_t ts;     /* OBS clock, ns */
	uint64_t pts_us; /* phone capture time, unix µs */
};

struct lancam {
	obs_source_t *source;

	/* settings, written by update() while the worker is stopped */
	char phone[128];
	char host[256];
	int port;
	volatile bool audio;
	bool close_when_hidden;
	bool shown;
	PTP_WORK refresh;
	HANDLE closing;
	volatile LONG refreshing;

	/* worker */
	HANDLE net_thread;
	HANDLE decode_thread;
	HANDLE stop_event;
	volatile bool stopping;

	SRWLOCK sock_lock;
	SOCKET sock;
	uint64_t last_keyframe_request;

	/* decode queue */
	CRITICAL_SECTION qlock;
	CONDITION_VARIABLE qcond;
	struct packet queue[MAX_QUEUED_FRAMES];
	size_t qhead, qcount;
	bool reset_decoder, clear_video, waiting_keyframe;

	/* phone clock -> OBS clock */
	bool offset_valid;
	int64_t offset_ns;
	int64_t window_min_ns;
	uint64_t window_start;

	/* audio format from HELLO */
	int audio_rate;
	int audio_channels;

	/* stats (written by the worker threads, read for the status line) */
	SRWLOCK status_lock;
	char status[256];
	char device[128];
	volatile LONG frames_in, frames_out, frames_dropped;
	volatile LONG64 latency_sum_us;
	volatile LONG latency_samples;
	uint64_t stats_start;
	int width, height, fps;
};

/* ------------------------------------------------------------------------- */
/* helpers */

static uint64_t unix_time_us(void)
{
	FILETIME ft;
	GetSystemTimePreciseAsFileTime(&ft);
	uint64_t t = ((uint64_t)ft.dwHighDateTime << 32) | ft.dwLowDateTime; /* 100 ns since 1601 */
	return t / 10 - 11644473600000000ULL;
}

static void set_status(struct lancam *s, const char *fmt, ...)
{
	char buf[256];
	va_list args;
	va_start(args, fmt);
	vsnprintf(buf, sizeof(buf), fmt, args);
	va_end(args);

	AcquireSRWLockExclusive(&s->status_lock);
	bool changed = strcmp(buf, s->status) != 0;
	if (changed)
		snprintf(s->status, sizeof(s->status), "%s", buf);
	ReleaseSRWLockExclusive(&s->status_lock);
	if (changed)
		blog(LOG_INFO, "[lancam] '%s': %s", obs_source_get_name(s->source), buf);
}

static bool wait_or_stop(struct lancam *s, DWORD ms)
{
	return WaitForSingleObject(s->stop_event, ms) == WAIT_OBJECT_0;
}

static uint64_t map_timestamp(struct lancam *s, uint64_t pts_us)
{
	uint64_t now = os_gettime_ns();
	if (!pts_us)
		return now;

	/* The smallest (arrival - capture) difference seen is the network's best case: map the
	 * phone clock with it so OBS gets the phone's own, jitter-free spacing. The minimum is
	 * re-taken every few seconds so clock drift between the two devices cannot accumulate. */
	int64_t diff = (int64_t)now - (int64_t)(pts_us * 1000);
	if (!s->offset_valid) {
		s->offset_valid = true;
		s->offset_ns = diff;
		s->window_min_ns = diff;
		s->window_start = now;
	}
	if (diff < s->window_min_ns)
		s->window_min_ns = diff;
	if (diff < s->offset_ns)
		s->offset_ns = diff;
	if (now - s->window_start > OFFSET_WINDOW_NS) {
		s->offset_ns = s->window_min_ns;
		s->window_min_ns = diff;
		s->window_start = now;
	}
	return (uint64_t)((int64_t)(pts_us * 1000) + s->offset_ns);
}

static void request_keyframe(struct lancam *s)
{
	uint8_t msg[HEADER_SIZE] = {MAGIC >> 8, MAGIC & 0xff, MSG_REQUEST_KEYFRAME};
	AcquireSRWLockExclusive(&s->sock_lock);
	uint64_t now = os_gettime_ns();
	if (s->sock != INVALID_SOCKET && !s->stopping &&
	    (!s->last_keyframe_request || now - s->last_keyframe_request >= KEYFRAME_REQUEST_GAP_NS)) {
		s->last_keyframe_request = now;
		/* A truncated control header would corrupt all subsequent requests. */
		if (send(s->sock, (const char *)msg, HEADER_SIZE, 0) != HEADER_SIZE)
			shutdown(s->sock, SD_BOTH);
	}
	ReleaseSRWLockExclusive(&s->sock_lock);
}

/* ------------------------------------------------------------------------- */
/* decode thread */

/* Called with qlock held. Returns how many packets were dropped. */
static long drain_queue(struct lancam *s)
{
	long dropped = 0;
	while (s->qcount) {
		av_buffer_unref(&s->queue[s->qhead].buf);
		s->qhead = (s->qhead + 1) % MAX_QUEUED_FRAMES;
		s->qcount--;
		dropped++;
	}
	return dropped;
}

static AVCodecContext *make_decoder(void)
{
	const AVCodec *codec = avcodec_find_decoder(AV_CODEC_ID_H264);
	if (!codec)
		return NULL;
	AVCodecContext *ctx = avcodec_alloc_context3(codec);
	if (!ctx)
		return NULL;
	/* Slice threads decode one frame on several cores without the one-frame-per-thread delay
	 * of frame threading. LOW_DELAY + FAST skip reorder buffering: the phone sends no B-frames. */
	ctx->thread_type = FF_THREAD_SLICE;
	/* Limit concurrent slice jobs on high-core-count hosts; single-slice frames need no extra jobs. */
	int cpus = av_cpu_count();
	ctx->thread_count = cpus > 8 ? 8 : cpus;
	ctx->flags |= AV_CODEC_FLAG_LOW_DELAY;
	ctx->flags2 |= AV_CODEC_FLAG2_FAST;
	if (avcodec_open2(ctx, codec, NULL) < 0) {
		avcodec_free_context(&ctx);
		return NULL;
	}
	return ctx;
}

static void output_frame(struct lancam *s, const AVFrame *frame, const struct packet *p)
{
	struct obs_source_frame2 out = {0};
	bool full = frame->color_range == AVCOL_RANGE_JPEG;

	switch (frame->format) {
	case AV_PIX_FMT_YUVJ420P:
		full = true;
		/* fall through */
	case AV_PIX_FMT_YUV420P:
		out.format = VIDEO_FORMAT_I420;
		break;
	case AV_PIX_FMT_NV12:
		out.format = VIDEO_FORMAT_NV12;
		break;
	default:
		blog(LOG_WARNING, "[lancam] Unsupported pixel format %d", frame->format);
		return;
	}

	enum video_colorspace cs = VIDEO_CS_709;
	if (frame->colorspace == AVCOL_SPC_BT470BG || frame->colorspace == AVCOL_SPC_SMPTE170M)
		cs = VIDEO_CS_601;

	out.range = full ? VIDEO_RANGE_FULL : VIDEO_RANGE_PARTIAL;
	video_format_get_parameters_for_format(cs, out.range, out.format, out.color_matrix, out.color_range_min,
					       out.color_range_max);
	for (size_t i = 0; i < MAX_AV_PLANES && i < AV_NUM_DATA_POINTERS; i++) {
		out.data[i] = frame->data[i];
		out.linesize[i] = (uint32_t)frame->linesize[i];
	}
	out.width = (uint32_t)frame->width;
	out.height = (uint32_t)frame->height;
	out.timestamp = p->ts;
	out.trc = VIDEO_TRC_DEFAULT;

	obs_source_output_video2(s->source, &out);

	InterlockedIncrement(&s->frames_out);
	if (p->pts_us) {
		int64_t latency = (int64_t)(unix_time_us() - p->pts_us);
		if (latency > 0 && latency < 10000000) {
			InterlockedAdd64(&s->latency_sum_us, latency);
			InterlockedIncrement(&s->latency_samples);
		}
	}
}

/* qlock serializes resets with packet admission. Never call into OBS or send while holding it. */
static void reset_video_locked(struct lancam *s)
{
	InterlockedAdd(&s->frames_dropped, drain_queue(s));
	s->waiting_keyframe = true;
	s->reset_decoder = true;
	WakeConditionVariable(&s->qcond);
}

static void reset_video(struct lancam *s, bool disconnected)
{
	EnterCriticalSection(&s->qlock);
	reset_video_locked(s);
	s->clear_video |= disconnected;
	LeaveCriticalSection(&s->qlock);
}

static DWORD WINAPI decode_thread(LPVOID arg)
{
	struct lancam *s = arg;
	AVCodecContext *ctx = make_decoder();
	AVPacket *pkt = av_packet_alloc();
	AVFrame *frame = av_frame_alloc();
	if (!ctx || !pkt || !frame) {
		set_status(s, "%s", T("Status.DecoderError"));
		goto done;
	}

	for (;;) {
		struct packet p = {0};
		EnterCriticalSection(&s->qlock);
		while (!s->qcount && !s->reset_decoder && !s->stopping)
			SleepConditionVariableCS(&s->qcond, &s->qlock, INFINITE);
		if (s->stopping) {
			LeaveCriticalSection(&s->qlock);
			break;
		}
		if (s->reset_decoder) {
			bool clear = s->clear_video;
			s->clear_video = false;
			s->reset_decoder = false;
			LeaveCriticalSection(&s->qlock);
			/* Clear on the output thread so an in-flight frame can't reappear after disconnect.
			 * Every keyframe carries SPS/PPS, even after a format change. Keep the worker pool. */
			if (clear)
				obs_source_output_video(s->source, NULL);
			avcodec_flush_buffers(ctx);
			continue;
		}
		p = s->queue[s->qhead];
		s->qhead = (s->qhead + 1) % MAX_QUEUED_FRAMES;
		s->qcount--;
		LeaveCriticalSection(&s->qlock);

		/* A refcounted packet lets avcodec_send_packet retain the wire data without copying it. */
		pkt->buf = p.buf;
		pkt->data = p.buf->data;
		pkt->size = (int)(p.buf->size - AV_INPUT_BUFFER_PADDING_SIZE);
		pkt->pts = (int64_t)p.ts;
		int ret = avcodec_send_packet(ctx, pkt);
		av_packet_unref(pkt);
		bool sent = ret == 0;
		while (sent && (ret = avcodec_receive_frame(ctx, frame)) == 0) {
			if (frame->decode_error_flags || (frame->flags & AV_FRAME_FLAG_CORRUPT)) {
				av_frame_unref(frame);
				ret = AVERROR_INVALIDDATA;
				break;
			}
			output_frame(s, frame, &p);
			av_frame_unref(frame);
		}
		if (!sent || ret != AVERROR(EAGAIN)) {
			/* Queued P-frames also depend on the damaged reference. A concurrent HELLO
			 * already scheduled a flush and may have queued its replacement keyframe. */
			EnterCriticalSection(&s->qlock);
			InterlockedIncrement(&s->frames_dropped);
			bool resync = !s->reset_decoder;
			if (resync)
				reset_video_locked(s);
			LeaveCriticalSection(&s->qlock);
			if (resync)
				request_keyframe(s);
		}
	}

done:
	av_frame_free(&frame);
	av_packet_free(&pkt);
	avcodec_free_context(&ctx);
	return 0;
}

static void submit_video(struct lancam *s, AVBufferRef *buf, bool keyframe, uint64_t pts_us)
{
	InterlockedIncrement(&s->frames_in);
	struct packet p = {buf, map_timestamp(s, pts_us), pts_us};
	EnterCriticalSection(&s->qlock);
	if (s->qcount >= MAX_QUEUED_FRAMES)
		reset_video_locked(s);
	if (s->waiting_keyframe && !keyframe) {
		LeaveCriticalSection(&s->qlock);
		InterlockedIncrement(&s->frames_dropped);
		av_buffer_unref(&buf);
		request_keyframe(s); /* retry if the phone missed the previous request */
		return;
	}
	s->waiting_keyframe = false;
	s->queue[(s->qhead + s->qcount) % MAX_QUEUED_FRAMES] = p;
	s->qcount++;
	WakeConditionVariable(&s->qcond);
	LeaveCriticalSection(&s->qlock);
}

/* ------------------------------------------------------------------------- */
/* network thread */

static SOCKET connect_to(struct lancam *s, const char *host, int port)
{
	char port_str[8];
	snprintf(port_str, sizeof(port_str), "%d", port);

	struct addrinfo hints = {0}, *res = NULL;
	hints.ai_family = AF_UNSPEC;
	hints.ai_socktype = SOCK_STREAM;
	hints.ai_protocol = IPPROTO_TCP;
	if (getaddrinfo(host, port_str, &hints, &res) != 0 || !res)
		return INVALID_SOCKET;

	SOCKET sock = INVALID_SOCKET;
	for (struct addrinfo *ai = res; ai && sock == INVALID_SOCKET && !s->stopping; ai = ai->ai_next) {
		SOCKET c = socket(ai->ai_family, ai->ai_socktype, ai->ai_protocol);
		if (c == INVALID_SOCKET)
			continue;

		u_long nonblocking = 1;
		ioctlsocket(c, FIONBIO, &nonblocking);
		connect(c, ai->ai_addr, (int)ai->ai_addrlen);

		/* Wait in short slices so stopping the source never hangs on a dead address. */
		bool ok = false;
		for (int waited = 0; waited < CONNECT_TIMEOUT_MS && !s->stopping; waited += 250) {
			fd_set wr, ex;
			FD_ZERO(&wr);
			FD_ZERO(&ex);
			FD_SET(c, &wr);
			FD_SET(c, &ex);
			struct timeval tv = {0, 250000};
			int n = select(0, NULL, &wr, &ex, &tv);
			if (n < 0 || FD_ISSET(c, &ex))
				break;
			if (n > 0 && FD_ISSET(c, &wr)) {
				ok = true;
				break;
			}
		}
		if (!ok) {
			closesocket(c);
			continue;
		}
		nonblocking = 0;
		ioctlsocket(c, FIONBIO, &nonblocking);
		sock = c;
	}
	freeaddrinfo(res);
	if (sock == INVALID_SOCKET)
		return INVALID_SOCKET;

	BOOL on = TRUE;
	int rcvbuf = 4 * 1024 * 1024, sndbuf = 256 * 1024;
	DWORD timeout = RECV_TIMEOUT_MS, send_timeout = QUICK_RETRY_MS;
	setsockopt(sock, IPPROTO_TCP, TCP_NODELAY, (const char *)&on, sizeof(on));
	setsockopt(sock, SOL_SOCKET, SO_RCVBUF, (const char *)&rcvbuf, sizeof(rcvbuf));
	setsockopt(sock, SOL_SOCKET, SO_SNDBUF, (const char *)&sndbuf, sizeof(sndbuf));
	setsockopt(sock, SOL_SOCKET, SO_KEEPALIVE, (const char *)&on, sizeof(on));
	setsockopt(sock, SOL_SOCKET, SO_RCVTIMEO, (const char *)&timeout, sizeof(timeout));
	setsockopt(sock, SOL_SOCKET, SO_SNDTIMEO, (const char *)&send_timeout, sizeof(send_timeout));
	return sock;
}

static bool recv_all(SOCKET sock, uint8_t *buf, size_t size)
{
	while (size) {
		int chunk = size > INT_MAX ? INT_MAX : (int)size;
		int n = recv(sock, (char *)buf, chunk, 0);
		if (n <= 0)
			return false;
		buf += n;
		size -= (size_t)n;
	}
	return true;
}

static uint32_t be32(const uint8_t *p)
{
	return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | p[3];
}

static uint64_t be64(const uint8_t *p)
{
	return ((uint64_t)be32(p) << 32) | be32(p + 4);
}

static void handle_hello(struct lancam *s, const char *json)
{
	obs_data_t *hello = obs_data_create_from_json(json);
	if (!hello)
		return;

	obs_data_t *video = obs_data_get_obj(hello, "video");
	obs_data_t *audio = obs_data_get_obj(hello, "audio");
	snprintf(s->device, sizeof(s->device), "%s",
		 obs_data_has_user_value(hello, "device") ? obs_data_get_string(hello, "device") : "iPhone");
	s->width = video ? (int)obs_data_get_int(video, "width") : 0;
	s->height = video ? (int)obs_data_get_int(video, "height") : 0;
	s->fps = video ? (int)obs_data_get_int(video, "fps") : 0;
	s->audio_rate = audio ? (int)obs_data_get_int(audio, "rate") : 48000;
	s->audio_channels = audio ? (int)obs_data_get_int(audio, "channels") : 1;
	if (s->audio_rate <= 0)
		s->audio_rate = 48000;
	if (s->audio_channels <= 0)
		s->audio_channels = 1;
	obs_data_release(video);
	obs_data_release(audio);
	obs_data_release(hello);

	set_status(s, T("Status.Streaming"), s->device, s->width, s->height, s->fps);

	/* After a HELLO the format may have changed: start over from the next keyframe. */
	reset_video(s, false);
	request_keyframe(s);
}

static void handle_audio(struct lancam *s, const uint8_t *payload, size_t size, uint64_t pts_us)
{
	if (!s->audio || !s->audio_channels)
		return;
	struct obs_source_audio a = {0};
	a.data[0] = payload;
	a.frames = (uint32_t)(size / (2 * (size_t)s->audio_channels));
	a.speakers = s->audio_channels >= 2 ? SPEAKERS_STEREO : SPEAKERS_MONO;
	a.format = AUDIO_FORMAT_16BIT;
	a.samples_per_sec = (uint32_t)s->audio_rate;
	a.timestamp = map_timestamp(s, pts_us);
	if (a.frames)
		obs_source_output_audio(s->source, &a);
}

static void log_stats(struct lancam *s)
{
	uint64_t now = os_gettime_ns();
	if (now - s->stats_start < STATS_PERIOD_NS)
		return;
	double secs = (double)(now - s->stats_start) / 1e9;
	LONG in = InterlockedExchange(&s->frames_in, 0);
	LONG out = InterlockedExchange(&s->frames_out, 0);
	LONG dropped = InterlockedExchange(&s->frames_dropped, 0);
	LONG64 lat_sum = InterlockedExchange64(&s->latency_sum_us, 0);
	LONG lat_n = InterlockedExchange(&s->latency_samples, 0);
	s->stats_start = now;
	char latency[64];
	if (lat_n)
		snprintf(latency, sizeof(latency), "~%.2f ms", (double)lat_sum / lat_n / 1000.0);
	else /* the phone's clock is ahead of the PC's: capture-to-display time can't be measured */
		snprintf(latency, sizeof(latency), "unknown (clocks not in sync)");
	blog(LOG_INFO, "[lancam] %dx%d | in %.1f fps | out %.1f fps | dropped %ld | latency %s", s->width, s->height,
	     in / secs, out / secs, dropped, latency);
}

static void run_session(struct lancam *s, SOCKET sock)
{
	uint8_t header[HEADER_SIZE];
	uint8_t *buf = NULL;
	size_t buf_size = 0;

	s->offset_valid = false;
	s->audio_channels = 0;
	s->stats_start = os_gettime_ns();
	InterlockedExchange(&s->frames_in, 0);
	InterlockedExchange(&s->frames_out, 0);
	InterlockedExchange(&s->frames_dropped, 0);
	InterlockedExchange64(&s->latency_sum_us, 0);
	InterlockedExchange(&s->latency_samples, 0);

	while (!s->stopping) {
		if (!recv_all(sock, header, HEADER_SIZE))
			break;
		uint16_t magic = (uint16_t)((header[0] << 8) | header[1]);
		uint8_t type = header[2], flags = header[3];
		uint64_t pts_us = be64(header + 4);
		uint32_t length = be32(header + 12);
		if (magic != MAGIC || length > MAX_PAYLOAD || (!length && (type == MSG_VIDEO || type == MSG_HELLO))) {
			blog(LOG_WARNING, "[lancam] Bad message (magic 0x%04x, %u bytes)", magic, length);
			break;
		}

		if (type == MSG_VIDEO) {
			/* FFmpeg needs zeroed padding after the bitstream. */
			AVBufferRef *video = av_buffer_alloc((size_t)length + AV_INPUT_BUFFER_PADDING_SIZE);
			if (!video || !recv_all(sock, video->data, length)) {
				av_buffer_unref(&video);
				break;
			}
			memset(video->data + length, 0, AV_INPUT_BUFFER_PADDING_SIZE);
			submit_video(s, video, (flags & FLAG_KEYFRAME) != 0, pts_us);
		} else {
			if (length > buf_size) {
				buf = brealloc(buf, (size_t)length + 1);
				buf_size = length;
			}
			if (length && !recv_all(sock, buf, length))
				break;
			if (type == MSG_AUDIO)
				handle_audio(s, buf, length, pts_us);
			else if (type == MSG_HELLO) {
				buf[length] = 0;
				handle_hello(s, (const char *)buf);
			}
		}
		log_stats(s);
	}
	bfree(buf);
}

static DWORD WINAPI net_thread(LPVOID arg)
{
	struct lancam *s = arg;

	while (!s->stopping) {
		char host[256];
		int port = s->port;
		char label[192];

		if (s->host[0]) {
			snprintf(host, sizeof(host), "%s", s->host);
			snprintf(label, sizeof(label), "%s", s->host);
		} else {
			struct lancam_phone phone;
			if (!lancam_discovery_find(s->phone, &phone)) {
				set_status(s, s->phone[0] ? T("Status.WaitingNamed") : T("Status.Searching"),
					   s->phone);
				if (wait_or_stop(s, 200))
					break;
				continue;
			}
			snprintf(host, sizeof(host), "%s", phone.host);
			snprintf(label, sizeof(label), "%s", phone.name);
			port = phone.port ? phone.port : port;
		}

		set_status(s, T("Status.Connecting"), label);
		SOCKET sock = connect_to(s, host, port);
		if (sock == INVALID_SOCKET) {
			if (s->stopping)
				break;
			set_status(s, T("Status.Unreachable"), label, host, port);
			if (wait_or_stop(s, RETRY_MS))
				break;
			continue;
		}

		AcquireSRWLockExclusive(&s->sock_lock);
		s->last_keyframe_request = 0;
		s->sock = sock;
		ReleaseSRWLockExclusive(&s->sock_lock);

		set_status(s, T("Status.Connected"), label);
		run_session(s, sock);

		AcquireSRWLockExclusive(&s->sock_lock);
		s->sock = INVALID_SOCKET;
		ReleaseSRWLockExclusive(&s->sock_lock);
		closesocket(sock);

		reset_video(s, true);
		if (s->stopping)
			break;
		set_status(s, T("Status.Lost"), label);
		if (wait_or_stop(s, QUICK_RETRY_MS))
			break;
	}
	return 0;
}

/* ------------------------------------------------------------------------- */
/* lifecycle */

static void stop_worker(struct lancam *s)
{
	if (!s->net_thread && !s->decode_thread)
		return;

	s->stopping = true;
	SetEvent(s->stop_event);
	AcquireSRWLockExclusive(&s->sock_lock);
	if (s->sock != INVALID_SOCKET)
		shutdown(s->sock, SD_BOTH); /* unblocks recv() */
	ReleaseSRWLockExclusive(&s->sock_lock);

	EnterCriticalSection(&s->qlock);
	WakeAllConditionVariable(&s->qcond);
	LeaveCriticalSection(&s->qlock);

	if (s->net_thread) {
		WaitForSingleObject(s->net_thread, INFINITE);
		CloseHandle(s->net_thread);
	}
	if (s->decode_thread) {
		WaitForSingleObject(s->decode_thread, INFINITE);
		CloseHandle(s->decode_thread);
	}
	s->net_thread = s->decode_thread = NULL;

	EnterCriticalSection(&s->qlock);
	drain_queue(s);
	s->reset_decoder = false;
	s->clear_video = false;
	LeaveCriticalSection(&s->qlock);

	obs_source_output_video(s->source, NULL);
	set_status(s, "%s", T("Status.Idle"));
}

static void start_worker(struct lancam *s)
{
	if (s->net_thread)
		return;
	s->stopping = false;
	s->waiting_keyframe = true;
	ResetEvent(s->stop_event);
	s->decode_thread = CreateThread(NULL, 0, decode_thread, s, 0, NULL);
	if (s->decode_thread)
		s->net_thread = CreateThread(NULL, 0, net_thread, s, 0, NULL);
	if (!s->net_thread) {
		stop_worker(s);
		set_status(s, "%s", T("Status.DecoderError"));
		return;
	}
	SetThreadPriority(s->decode_thread, THREAD_PRIORITY_ABOVE_NORMAL);
	SetThreadPriority(s->net_thread, THREAD_PRIORITY_ABOVE_NORMAL);
}

static void apply_running(struct lancam *s)
{
	if (s->close_when_hidden && !s->shown)
		stop_worker(s);
	else
		start_worker(s);
}

static const char *lancam_get_name(void *unused)
{
	UNUSED_PARAMETER(unused);
	return T("LanCam");
}

static void lancam_update(void *data, obs_data_t *settings)
{
	struct lancam *s = data;
	const char *phone = obs_data_get_string(settings, "phone");
	const char *host = obs_data_get_string(settings, "host");
	int port = (int)obs_data_get_int(settings, "port");
	bool close_when_hidden = obs_data_get_bool(settings, "close_when_hidden");

	char host_trimmed[256];
	snprintf(host_trimmed, sizeof(host_trimmed), "%s", host ? host : "");
	char *h = host_trimmed;
	while (*h == ' ')
		h++;
	for (size_t n = strlen(h); n && h[n - 1] == ' '; n--)
		h[n - 1] = 0;

	bool reconnect = strcmp(phone, s->phone) != 0 || strcmp(h, s->host) != 0 || port != s->port ||
			 close_when_hidden != s->close_when_hidden;

	s->audio = obs_data_get_bool(settings, "audio");
	obs_source_set_async_unbuffered(s->source, obs_data_get_bool(settings, "low_latency"));

	if (reconnect) {
		stop_worker(s);
		snprintf(s->phone, sizeof(s->phone), "%s", phone);
		snprintf(s->host, sizeof(s->host), "%s", h);
		s->port = port > 0 && port < 65536 ? port : DEFAULT_PORT;
		s->close_when_hidden = close_when_hidden;
	}
	apply_running(s);
}

static void *lancam_create(obs_data_t *settings, obs_source_t *source)
{
	struct lancam *s = bzalloc(sizeof(*s));
	s->source = source;
	s->sock = INVALID_SOCKET;
	s->port = -1; /* forces the first update to start the worker */
	InitializeSRWLock(&s->sock_lock);
	InitializeSRWLock(&s->status_lock);
	InitializeCriticalSection(&s->qlock);
	InitializeConditionVariable(&s->qcond);
	s->stop_event = CreateEvent(NULL, TRUE, FALSE, NULL);
	snprintf(s->status, sizeof(s->status), "%s", T("Status.Idle"));

	lancam_discovery_start();
	lancam_update(s, settings);
	return s;
}

static void lancam_destroy(void *data)
{
	struct lancam *s = data;
	if (s->refresh) {
		SetEvent(s->closing);
		WaitForThreadpoolWorkCallbacks(s->refresh, TRUE);
		CloseThreadpoolWork(s->refresh);
	}
	if (s->closing)
		CloseHandle(s->closing);
	stop_worker(s);
	lancam_discovery_stop();
	CloseHandle(s->stop_event);
	DeleteCriticalSection(&s->qlock);
	bfree(s);
}

static void lancam_show(void *data)
{
	struct lancam *s = data;
	s->shown = true;
	apply_running(s);
}

static void lancam_hide(void *data)
{
	struct lancam *s = data;
	s->shown = false;
	apply_running(s);
}

static void lancam_defaults(obs_data_t *settings)
{
	obs_data_set_default_string(settings, "phone", "");
	obs_data_set_default_string(settings, "host", "");
	obs_data_set_default_int(settings, "port", DEFAULT_PORT);
	obs_data_set_default_bool(settings, "audio", true);
	obs_data_set_default_bool(settings, "low_latency", true);
	obs_data_set_default_bool(settings, "close_when_hidden", false);
}

static void CALLBACK refresh_phones(PTP_CALLBACK_INSTANCE instance, void *data, PTP_WORK work)
{
	struct lancam *s = data;
	lancam_discovery_restart();
	/* Give Bonjour the same time to respond without blocking OBS's properties dialog. */
	if (WaitForSingleObject(s->closing, 1500) == WAIT_TIMEOUT)
		obs_source_update_properties(s->source);
	InterlockedExchange(&s->refreshing, 0);
}

static bool refresh_clicked(obs_properties_t *props, obs_property_t *property, void *data)
{
	UNUSED_PARAMETER(props);
	UNUSED_PARAMETER(property);
	struct lancam *s = data;
	if (!s->closing)
		s->closing = CreateEvent(NULL, TRUE, FALSE, NULL);
	if (s->closing && !s->refresh)
		s->refresh = CreateThreadpoolWork(refresh_phones, s, NULL);
	if (!s->refresh)
		return true; /* use the live list if Windows could not schedule a search */
	if (!InterlockedExchange(&s->refreshing, 1))
		SubmitThreadpoolWork(s->refresh);
	return false;
}

static obs_properties_t *lancam_properties(void *data)
{
	struct lancam *s = data;
	obs_properties_t *props = obs_properties_create();

	char status[256];
	AcquireSRWLockShared(&s->status_lock);
	snprintf(status, sizeof(status), "%s", s->status);
	ReleaseSRWLockShared(&s->status_lock);
	obs_properties_add_text(props, "status", status, OBS_TEXT_INFO);

	obs_property_t *list =
		obs_properties_add_list(props, "phone", T("Phone"), OBS_COMBO_TYPE_LIST, OBS_COMBO_FORMAT_STRING);
	obs_property_list_add_string(list, T("Phone.Auto"), "");

	struct lancam_phone phones[LANCAM_MAX_PHONES];
	size_t n = lancam_discovery_list(phones, LANCAM_MAX_PHONES);
	bool current_listed = !s->phone[0];
	for (size_t i = 0; i < n; i++) {
		char label[256];
		snprintf(label, sizeof(label), "%s (%s)", phones[i].name, phones[i].host);
		obs_property_list_add_string(list, label, phones[i].name);
		if (strcmp(phones[i].name, s->phone) == 0)
			current_listed = true;
	}
	if (!current_listed) {
		char label[256];
		snprintf(label, sizeof(label), T("Phone.NotFound"), s->phone);
		obs_property_list_add_string(list, label, s->phone);
	}

	obs_properties_add_button2(props, "refresh", T("Refresh"), refresh_clicked, s);

	obs_property_t *host = obs_properties_add_text(props, "host", T("Host"), OBS_TEXT_DEFAULT);
	obs_property_set_long_description(host, T("Host.Description"));
	obs_properties_add_int(props, "port", T("Port"), 1, 65535, 1);

	obs_property_t *audio = obs_properties_add_bool(props, "audio", T("Audio"));
	obs_property_set_long_description(audio, T("Audio.Description"));
	obs_property_t *low = obs_properties_add_bool(props, "low_latency", T("LowLatency"));
	obs_property_set_long_description(low, T("LowLatency.Description"));
	obs_property_t *hide = obs_properties_add_bool(props, "close_when_hidden", T("CloseWhenHidden"));
	obs_property_set_long_description(hide, T("CloseWhenHidden.Description"));

	return props;
}

struct obs_source_info lancam_source_info = {
	.id = "lancam_source",
	.type = OBS_SOURCE_TYPE_INPUT,
	.output_flags = OBS_SOURCE_ASYNC_VIDEO | OBS_SOURCE_AUDIO | OBS_SOURCE_DO_NOT_DUPLICATE,
	.get_name = lancam_get_name,
	.create = lancam_create,
	.destroy = lancam_destroy,
	.update = lancam_update,
	.get_defaults = lancam_defaults,
	.get_properties = lancam_properties,
	.show = lancam_show,
	.hide = lancam_hide,
	.icon_type = OBS_ICON_TYPE_CAMERA,
};
