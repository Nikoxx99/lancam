Pod::Spec.new do |s|
  s.name           = 'LanCamStream'
  s.version        = '0.1.0'
  s.summary        = 'Camera + microphone capture, low-latency H.264 encoding and LAN streaming for LanCam'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Nicolas Echeverry'
  s.homepage       = 'https://github.com/Nikoxx99/lancam'
  s.platforms      = { :ios => '17.0' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/Nikoxx99/lancam.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }

  s.frameworks = 'AVFoundation', 'VideoToolbox', 'CoreMedia', 'CoreVideo'
  s.source_files = '**/*.{h,m,swift}'
end
