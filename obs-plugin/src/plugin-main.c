#include <winsock2.h>
#include <windows.h>

#include <obs-module.h>

#include "lancam.h"

OBS_DECLARE_MODULE()
OBS_MODULE_USE_DEFAULT_LOCALE("lancam", "en-US")

MODULE_EXPORT const char *obs_module_name(void)
{
	return "LanCam";
}

MODULE_EXPORT const char *obs_module_description(void)
{
	return obs_module_text("Description");
}

bool obs_module_load(void)
{
	WSADATA wsa;
	if (WSAStartup(MAKEWORD(2, 2), &wsa) != 0) {
		blog(LOG_ERROR, "[lancam] WSAStartup failed");
		return false;
	}
	obs_register_source(&lancam_source_info);
	blog(LOG_INFO, "[lancam] Plugin %s loaded", LANCAM_VERSION);
	return true;
}

void obs_module_unload(void)
{
	WSACleanup();
}
