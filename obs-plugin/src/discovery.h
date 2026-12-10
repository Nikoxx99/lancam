#pragma once

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define LANCAM_MAX_PHONES 16

struct lancam_phone {
	char name[128]; /* Bonjour instance name: the iPhone's name */
	char host[64];  /* IPv4 (or IPv6) literal */
	uint16_t port;
};

/* Reference-counted Bonjour browser for _lancam._tcp (Windows DnsServiceBrowse). */
void lancam_discovery_start(void);
void lancam_discovery_stop(void);

/* Forget what was found and browse again. */
void lancam_discovery_restart(void);

/* Copies up to `max` resolved phones, sorted by name. Returns how many. */
size_t lancam_discovery_list(struct lancam_phone *out, size_t max);

/* Finds a phone by name, or the first one found when `name` is NULL or empty. */
bool lancam_discovery_find(const char *name, struct lancam_phone *out);
