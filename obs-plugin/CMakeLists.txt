cmake_minimum_required(VERSION 3.28)

project(lancam VERSION 0.2.0 LANGUAGES C)

if(NOT MSVC OR NOT CMAKE_SIZEOF_VOID_P EQUAL 8)
  message(FATAL_ERROR "LanCam's OBS plugin builds with MSVC for 64-bit Windows")
endif()

# Fetched by scripts/build.ps1: libobs headers from the OBS Studio sources and FFmpeg from
# obs-deps (the same FFmpeg build that ships inside OBS, so the plugin loads OBS's own DLLs).
set(OBS_SOURCE_DIR "${CMAKE_CURRENT_SOURCE_DIR}/.deps/obs-studio" CACHE PATH "OBS Studio source tree")
set(OBS_DEPS_DIR "${CMAKE_CURRENT_SOURCE_DIR}/.deps/obs-deps" CACHE PATH "obs-deps (windows-deps-*-x64)")

if(NOT EXISTS "${OBS_SOURCE_DIR}/libobs/obs-module.h")
  message(FATAL_ERROR "libobs headers not found in ${OBS_SOURCE_DIR}. Run scripts/build.ps1")
endif()
if(NOT EXISTS "${OBS_DEPS_DIR}/include/libavcodec/avcodec.h")
  message(FATAL_ERROR "FFmpeg not found in ${OBS_DEPS_DIR}. Run scripts/build.ps1")
endif()

# Import library for obs.dll built from the list of functions the plugin uses: no need to
# build libobs or ship OBS binaries just to link.
set(OBS_IMPORT_LIB "${CMAKE_CURRENT_BINARY_DIR}/obs.lib")
add_custom_command(
  OUTPUT "${OBS_IMPORT_LIB}"
  COMMAND "${CMAKE_AR}" /nologo /machine:x64 "/def:${CMAKE_CURRENT_SOURCE_DIR}/cmake/obs.def"
          "/out:${OBS_IMPORT_LIB}"
  DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/cmake/obs.def"
  COMMENT "Generating obs.lib")
add_custom_target(obs_import_lib DEPENDS "${OBS_IMPORT_LIB}")

add_library(lancam MODULE src/plugin-main.c src/lancam-source.c src/discovery.c)
add_dependencies(lancam obs_import_lib)

# SYSTEM: /W4 /WX applies to our code, not to the libobs and FFmpeg headers.
target_include_directories(lancam SYSTEM PRIVATE "${OBS_SOURCE_DIR}/libobs" "${CMAKE_CURRENT_SOURCE_DIR}/cmake/include"
                                                 "${OBS_DEPS_DIR}/include")
target_compile_definitions(lancam PRIVATE WIN32_LEAN_AND_MEAN NOMINMAX _CRT_SECURE_NO_WARNINGS
                                          _WIN32_WINNT=0x0A00 LANCAM_VERSION_STRING="${PROJECT_VERSION}")
target_compile_options(lancam PRIVATE /W4 /WX /utf-8 /wd4201 /wd4204 /wd4100)
target_link_libraries(lancam PRIVATE "${OBS_IMPORT_LIB}" "${OBS_DEPS_DIR}/lib/avcodec.lib"
                                     "${OBS_DEPS_DIR}/lib/avutil.lib" ws2_32 dnsapi)
set_target_properties(lancam PROPERTIES C_STANDARD 17 MSVC_RUNTIME_LIBRARY "MultiThreadedDLL")

# OBS 32+ layout for third-party plugins:
#   C:/ProgramData/obs-studio/plugins/lancam/lancam.dll
#   C:/ProgramData/obs-studio/plugins/lancam/data/locale/*.ini
install(TARGETS lancam LIBRARY DESTINATION lancam RUNTIME DESTINATION lancam)
install(DIRECTORY data/ DESTINATION lancam/data)
