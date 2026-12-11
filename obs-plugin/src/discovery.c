/*
 * Bonjour discovery of LanCam iPhones with the Windows DNS-SD API (Windows 10 1709+).
 *
 * The browser keeps running while at least one LanCam source exists. Every PTR record for
 * _lancam._tcp.local starts an asynchronous resolve; resolved phones are kept in a small table
 * that the sources read when they (re)connect and that the properties dialog lists.
 */

#include <winsock2.h>
#include <ws2tcpip.h>
#include <windows.h>
#include <windns.h>

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include <obs-module.h>

#include "discovery.h"

#define SERVICE_QUERY L"_lancam._tcp.local"
#define SERVICE_SUFFIX "._lancam._tcp.local"

struct entry {
	bool used;
	bool resolved;
	bool resolving;
	wchar_t instance[256];
	struct lancam_phone phone;
};

struct resolve_ctx {
	DNS_SERVICE_CANCEL cancel;
	wchar_t instance[256];
};

/* A restart can overlap another source's creation or destruction. Serialize lifecycle
 * operations separately: browse_end_locked releases the table lock to drain callbacks. */
static SRWLOCK lifecycle = SRWLOCK_INIT;
static SRWLOCK lock = SRWLOCK_INIT;
static struct entry entries[LANCAM_MAX_PHONES];
static long users;
static bool browsing;
static DNS_SERVICE_CANCEL browse_cancel;
static struct resolve_ctx *pending[LANCAM_MAX_PHONES];
static volatile LONG callbacks_in_flight;

static void utf8_from_wide(const wchar_t *in, char *out, size_t size)
{
	if (!WideCharToMultiByte(CP_UTF8, 0, in, -1, out, (int)size, NULL, NULL))
		out[0] = 0;
	out[size - 1] = 0;
}

static void label_from_instance(const wchar_t *instance, char *out, size_t size)
{
	utf8_from_wide(instance, out, size);
	size_t len = strlen(out), suffix = strlen(SERVICE_SUFFIX);
	if (len > suffix && _stricmp(out + len - suffix, SERVICE_SUFFIX) == 0)
		out[len - suffix] = 0;
}

static struct entry *find_entry(const wchar_t *instance)
{
	for (size_t i = 0; i < LANCAM_MAX_PHONES; i++)
		if (entries[i].used && _wcsicmp(entries[i].instance, instance) == 0)
			return &entries[i];
	return NULL;
}

static bool host_from_name(const wchar_t *host_name, char *out, size_t size)
{
	ADDRINFOW hints = {0}, *res = NULL;
	hints.ai_family = AF_INET;
	hints.ai_socktype = SOCK_STREAM;
	if (GetAddrInfoW(host_name, NULL, &hints, &res) != 0 || !res)
		return false;
	bool ok = inet_ntop(AF_INET, &((struct sockaddr_in *)res->ai_addr)->sin_addr, out, size) != NULL;
	FreeAddrInfoW(res);
	return ok;
}

static void remove_pending(struct resolve_ctx *ctx)
{
	for (size_t i = 0; i < LANCAM_MAX_PHONES; i++)
		if (pending[i] == ctx)
			pending[i] = NULL;
}

static VOID WINAPI on_resolved(DWORD status, PVOID context, PDNS_SERVICE_INSTANCE instance)
{
	struct resolve_ctx *ctx = context;
	char host[64] = {0};
	uint16_t port = 0;

	if (status == ERROR_SUCCESS && instance) {
		if (instance->ip4Address) {
			struct in_addr addr;
			addr.S_un.S_addr = *instance->ip4Address;
			inet_ntop(AF_INET, &addr, host, sizeof(host));
		} else if (instance->pszHostName) {
			host_from_name(instance->pszHostName, host, sizeof(host));
		}
		if (!host[0] && instance->ip6Address)
			inet_ntop(AF_INET6, instance->ip6Address, host, sizeof(host));
		port = instance->wPort;
	}
	if (instance)
		DnsServiceFreeInstance(instance);

	AcquireSRWLockExclusive(&lock);
	remove_pending(ctx);
	struct entry *e = find_entry(ctx->instance);
	if (e) {
		e->resolving = false;
		if (host[0] && port) {
			snprintf(e->phone.host, sizeof(e->phone.host), "%s", host);
			e->phone.port = port;
			if (!e->resolved)
				blog(LOG_INFO, "[lancam] Found %s at %s:%u", e->phone.name, host, port);
			e->resolved = true;
		}
	}
	ReleaseSRWLockExclusive(&lock);

	free(ctx);
	InterlockedDecrement(&callbacks_in_flight);
}

/* Called with the lock held. */
static void start_resolve(struct entry *e)
{
	size_t slot = LANCAM_MAX_PHONES;
	for (size_t i = 0; i < LANCAM_MAX_PHONES; i++) {
		if (!pending[i]) {
			slot = i;
			break;
		}
	}
	if (slot == LANCAM_MAX_PHONES)
		return;

	struct resolve_ctx *ctx = calloc(1, sizeof(*ctx));
	if (!ctx)
		return;
	wcsncpy_s(ctx->instance, _countof(ctx->instance), e->instance, _TRUNCATE);

	DNS_SERVICE_RESOLVE_REQUEST req = {0};
	req.Version = DNS_QUERY_REQUEST_VERSION1;
	req.InterfaceIndex = 0;
	req.QueryName = ctx->instance;
	req.pResolveCompletionCallback = on_resolved;
	req.pQueryContext = ctx;

	InterlockedIncrement(&callbacks_in_flight);
	if (DnsServiceResolve(&req, &ctx->cancel) != DNS_REQUEST_PENDING) {
		InterlockedDecrement(&callbacks_in_flight);
		free(ctx);
		return;
	}
	pending[slot] = ctx;
	e->resolving = true;
}

static VOID WINAPI on_browse(DWORD status, PVOID context, PDNS_RECORD records)
{
	UNUSED_PARAMETER(context);
	if (status == ERROR_SUCCESS && records) {
		AcquireSRWLockExclusive(&lock);
		/* A late answer after cancelling must not start resolves nobody will cancel. */
		for (PDNS_RECORDW r = browsing ? (PDNS_RECORDW)records : NULL; r; r = r->pNext) {
			if (r->wType != DNS_TYPE_PTR || !r->Data.PTR.pNameHost)
				continue;
			const wchar_t *instance = r->Data.PTR.pNameHost;
			struct entry *e = find_entry(instance);
			if (r->dwTtl == 0) { /* goodbye packet: the app closed */
				if (e) {
					blog(LOG_INFO, "[lancam] %s left the network", e->phone.name);
					memset(e, 0, sizeof(*e));
				}
				continue;
			}
			if (!e) {
				for (size_t i = 0; i < LANCAM_MAX_PHONES; i++) {
					if (!entries[i].used) {
						e = &entries[i];
						break;
					}
				}
				if (!e)
					continue;
				memset(e, 0, sizeof(*e));
				e->used = true;
				wcsncpy_s(e->instance, _countof(e->instance), instance, _TRUNCATE);
				label_from_instance(instance, e->phone.name, sizeof(e->phone.name));
			}
			/* Resolve again on every announcement: the phone may have a new IP. */
			if (!e->resolving)
				start_resolve(e);
		}
		ReleaseSRWLockExclusive(&lock);
	}
	if (records)
		DnsRecordListFree(records, DnsFreeRecordList);
}

/* Called with the lock held. */
static void browse_begin(void)
{
	DNS_SERVICE_BROWSE_REQUEST req = {0};
	req.Version = DNS_QUERY_REQUEST_VERSION1;
	req.InterfaceIndex = 0;
	req.QueryName = SERVICE_QUERY;
	req.pBrowseCallback = on_browse;
	req.pQueryContext = NULL;

	memset(&browse_cancel, 0, sizeof(browse_cancel));
	DNS_STATUS st = DnsServiceBrowse(&req, &browse_cancel);
	browsing = st == DNS_REQUEST_PENDING;
	if (!browsing)
		blog(LOG_WARNING, "[lancam] Bonjour browse failed (%ld); type the iPhone's IP instead", (long)st);
}

/* Called with the lock held; releases it while waiting for callbacks to drain. */
static void browse_end_locked(void)
{
	if (browsing) {
		DnsServiceBrowseCancel(&browse_cancel);
		browsing = false;
	}
	for (size_t i = 0; i < LANCAM_MAX_PHONES; i++)
		if (pending[i])
			DnsServiceResolveCancel(&pending[i]->cancel);

	/* Cancelled resolves still call back (with ERROR_CANCELLED) and free their context. */
	ReleaseSRWLockExclusive(&lock);
	for (int i = 0; i < 100 && callbacks_in_flight > 0; i++)
		Sleep(10);
	AcquireSRWLockExclusive(&lock);
}

void lancam_discovery_start(void)
{
	AcquireSRWLockExclusive(&lifecycle);
	AcquireSRWLockExclusive(&lock);
	if (users++ == 0)
		browse_begin();
	ReleaseSRWLockExclusive(&lock);
	ReleaseSRWLockExclusive(&lifecycle);
}

void lancam_discovery_stop(void)
{
	AcquireSRWLockExclusive(&lifecycle);
	AcquireSRWLockExclusive(&lock);
	if (users > 0 && --users == 0) {
		browse_end_locked();
		memset(entries, 0, sizeof(entries));
	}
	ReleaseSRWLockExclusive(&lock);
	ReleaseSRWLockExclusive(&lifecycle);
}

void lancam_discovery_restart(void)
{
	AcquireSRWLockExclusive(&lifecycle);
	AcquireSRWLockExclusive(&lock);
	if (users > 0) {
		browse_end_locked();
		memset(entries, 0, sizeof(entries));
		browse_begin();
	}
	ReleaseSRWLockExclusive(&lock);
	ReleaseSRWLockExclusive(&lifecycle);
}

static int compare_phones(const void *a, const void *b)
{
	return _stricmp(((const struct lancam_phone *)a)->name, ((const struct lancam_phone *)b)->name);
}

size_t lancam_discovery_list(struct lancam_phone *out, size_t max)
{
	size_t n = 0;
	AcquireSRWLockShared(&lock);
	for (size_t i = 0; i < LANCAM_MAX_PHONES && n < max; i++)
		if (entries[i].used && entries[i].resolved)
			out[n++] = entries[i].phone;
	ReleaseSRWLockShared(&lock);
	qsort(out, n, sizeof(*out), compare_phones);
	return n;
}

bool lancam_discovery_find(const char *name, struct lancam_phone *out)
{
	struct lancam_phone list[LANCAM_MAX_PHONES];
	size_t n = lancam_discovery_list(list, LANCAM_MAX_PHONES);
	for (size_t i = 0; i < n; i++) {
		if (!name || !*name || strcmp(list[i].name, name) == 0) {
			*out = list[i];
			return true;
		}
	}
	return false;
}
