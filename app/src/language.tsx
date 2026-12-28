import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import type { Microphone } from '../modules/lancam-stream';
import { color, radius, size, space, type } from './theme';

const en = {
  permissions: 'Enable the camera and microphone',
  startup: "LanCam couldn't start",
  permissionsDetail: 'LanCam needs both permissions to stream to your PC.',
  settings: 'Open Settings',
  retry: 'Try again',
  dim: 'Dim screen',
  rear: 'Rear camera',
  front: 'Front camera',
  pausedDetail: 'Video and audio paused',
  grid: 'Grid',
  unlock: 'Unlock controls',
  lock: 'Lock controls',
  unlockHint: 'Touch and hold to unlock',
  unlockDetail: 'Hold the padlock to unlock controls',
  quality: 'Quality',
  mic: 'Microphone',
  auto: 'Automatic',
  bright: 'Restore brightness',
  back: 'Tap to show the viewfinder',
  resume: 'Resume streaming',
  pause: 'Pause streaming',
  close: 'Close',
  error: 'Error',
  paused: 'Paused',
  live: 'Live',
  offline: 'No Wi-Fi',
  waiting: 'Waiting for PC',
  connection: 'View connection',
  tapRetry: 'Tap to retry.',
  hot: 'iPhone is hot. Dim the screen or lower video quality.',
  slow: 'Slow network. LanCam reduced the video bitrate.',
  network: 'Connect your iPhone to the same network as your PC.',
  hint: 'In OBS, add the iPhone (LanCam) source.',
  videoQuality: 'Video quality',
  unsupported: 'Unavailable with this lens.',
  autoMic: 'Use the input selected by your iPhone.',
  stream: 'Stream',
  connect: 'Connect to OBS',
  pc: 'Connected PC',
  video: 'Video',
  drops: 'Dropped frames in the last second',
  temperature: 'Temperature',
  battery: 'Battery',
  charging: 'charging',
  resumeHelp: 'Resume streaming to connect your PC.',
  wifiHelp: 'Connect your iPhone and PC to the same network.',
  obsHelp: 'In OBS, select Sources, click + and choose iPhone (LanCam).',
  virtualHelp: 'For video calls, click Start Virtual Camera in OBS.',
  ipHelp: 'If your iPhone doesn’t appear, enter these values in the source properties.',
  ip: 'iPhone IP',
  port: 'Port',
  builtIn: 'iPhone microphone',
  wired: 'Wired',
  usb: 'USB or wireless receiver',
  other: 'External',
  nominal: 'Normal',
  fair: 'Moderate',
  serious: 'High',
  critical: 'Critical',
  ultraWide: 'Ultra Wide',
  wide: 'Main',
  telephoto: 'Telephoto',
  autoLens: 'Automatic lens',
  bottomMic: 'Bottom',
  topMic: 'Top',
  frontMic: 'Front',
  rearMic: 'Back',
  low: 'Uses less battery and bandwidth.',
  standard: 'For calls and long streams.',
  fast: 'For fast motion. Uses more battery.',
  language: 'Language',
  privacy: 'Privacy policy',
  privacyError: 'Couldn’t open the privacy policy. Try this address in your browser.',
  trustedNetwork: 'Use only trusted networks. Other devices on the network can access your unencrypted video and audio.',
  noCamera: 'No camera available.',
  cameraError: 'Couldn’t open the camera.',
  formatError: 'Choose another video quality for this lens.',
  micError: 'Couldn’t start the microphone.',
  micMissing: 'Microphone disconnected. Choose another input.',
  encoderError: 'Couldn’t start video encoding.',
  networkError: 'Couldn’t open the network port.',
  portBusy: 'Port 8547 is in use.',
  captureError: 'Couldn’t start the camera and microphone.',
  unknownError: 'Couldn’t apply the stream settings.',
};
export type Copy = typeof en;
const es: Copy = {
  permissions: 'Activa la cámara y el micrófono',
  startup: 'No pudimos iniciar LanCam',
  permissionsDetail: 'LanCam necesita ambos permisos para transmitir al PC.',
  settings: 'Abrir Ajustes',
  retry: 'Reintentar',
  dim: 'Atenuar pantalla',
  rear: 'Cámara trasera',
  front: 'Cámara frontal',
  pausedDetail: 'Video y audio en pausa',
  grid: 'Cuadrícula',
  unlock: 'Desbloquear controles',
  lock: 'Bloquear controles',
  unlockHint: 'Mantén pulsado para desbloquear',
  unlockDetail: 'Mantén pulsado el candado para desbloquear',
  quality: 'Calidad',
  mic: 'Micrófono',
  auto: 'Automático',
  bright: 'Restaurar brillo',
  back: 'Toca para volver al visor',
  resume: 'Reanudar la transmisión',
  pause: 'Pausar la transmisión',
  close: 'Cerrar',
  error: 'Error',
  paused: 'En pausa',
  live: 'En vivo',
  offline: 'Sin Wi-Fi',
  waiting: 'Esperando al PC',
  connection: 'Ver conexión',
  tapRetry: 'Toca para reintentar.',
  hot: 'Temperatura alta. Atenúa la pantalla o baja la calidad.',
  slow: 'Red lenta. LanCam redujo la tasa de video.',
  network: 'Conecta el iPhone a la red del PC.',
  hint: 'En OBS, agrega la fuente iPhone (LanCam).',
  videoQuality: 'Calidad de video',
  unsupported: 'No disponible con este lente.',
  autoMic: 'Usa la entrada que elija el iPhone.',
  stream: 'Transmisión',
  connect: 'Conectar con OBS',
  pc: 'PC conectado',
  video: 'Video',
  drops: 'Descartes del último segundo',
  temperature: 'Temperatura',
  battery: 'Batería',
  charging: 'cargando',
  resumeHelp: 'Reanuda la transmisión para conectar el PC.',
  wifiHelp: 'Conecta el iPhone a la misma red que el PC.',
  obsHelp: 'En OBS, ve a Fuentes, pulsa + y elige iPhone (LanCam).',
  virtualHelp: 'Para usarla en videollamadas, pulsa Iniciar cámara virtual en OBS.',
  ipHelp: 'Si el iPhone no aparece, ingresa estos datos en las propiedades de la fuente.',
  ip: 'IP del iPhone',
  port: 'Puerto',
  builtIn: 'Micrófono del iPhone',
  wired: 'De cable',
  usb: 'USB o receptor inalámbrico',
  other: 'Externo',
  nominal: 'Normal',
  fair: 'Moderada',
  serious: 'Alta',
  critical: 'Crítica',
  ultraWide: 'Ultra gran angular',
  wide: 'Principal',
  telephoto: 'Teleobjetivo',
  autoLens: 'Lente automático',
  bottomMic: 'Inferior',
  topMic: 'Superior',
  frontMic: 'Frontal',
  rearMic: 'Trasero',
  low: 'Menor consumo de batería y de red.',
  standard: 'Para llamadas y emisiones largas.',
  fast: 'Para escenas con movimiento. Usa más batería.',
  language: 'Idioma',
  privacy: 'Política de privacidad',
  privacyError: 'No se pudo abrir la política de privacidad. Prueba esta dirección en tu navegador.',
  trustedNetwork: 'Usa solo redes de confianza. El video y el audio viajan sin cifrar y otros equipos de la red pueden acceder a ellos.',
  noCamera: 'No hay una cámara disponible.',
  cameraError: 'No se pudo abrir la cámara.',
  formatError: 'Elige otra calidad de video para este lente.',
  micError: 'No se pudo activar el micrófono.',
  micMissing: 'Micrófono desconectado. Elige otra entrada.',
  encoderError: 'No se pudo iniciar el codificador de video.',
  networkError: 'No se pudo abrir el puerto de red.',
  portBusy: 'El puerto 8547 está ocupado.',
  captureError: 'No se pudo activar la cámara y el micrófono.',
  unknownError: 'No se pudieron aplicar los ajustes de transmisión.',
};

const KEY = 'lancam.language';
type Language = 'en' | 'es';
const LanguageContext = createContext<{ language: Language; t: Copy; select: (language: Language) => void }>({
  language: 'en',
  t: en,
  select: () => {},
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>('en');
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((value) => {
        if (value === 'es') setLanguage(value);
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);
  function select(next: Language) {
    setLanguage(next);
    AsyncStorage.setItem(KEY, next).catch(() => {});
  }
  return (
    <LanguageContext.Provider value={{ language, t: language === 'es' ? es : en, select }}>
      {loaded && children}
    </LanguageContext.Provider>
  );
}

export const useLanguage = () => useContext(LanguageContext);

export function LanguageAndPrivacy() {
  const { language, t } = useLanguage();
  const url = language === 'es'
    ? 'https://nikoxx99.github.io/lancam/es/privacy/'
    : 'https://nikoxx99.github.io/lancam/privacy/';
  return (
    <View style={styles.preferences}>
      <LanguagePicker />
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t.privacy}
        onPress={() => Linking.openURL(url).catch(() => Alert.alert(t.privacyError, url))}
        style={styles.link}
      >
        {({ pressed }) => (
          <Text style={[type.label, { color: pressed ? color.text : color.accent }]}>{t.privacy}</Text>
        )}
      </Pressable>
    </View>
  );
}

function LanguagePicker() {
  const { language, select, t } = useLanguage();
  return (
    <View style={styles.picker} accessibilityRole="radiogroup" accessibilityLabel={t.language}>
      {(['en', 'es'] as const).map((code) => (
        <Pressable
          key={code}
          accessibilityRole="radio"
          accessibilityLanguage={code}
          accessibilityState={{ selected: language === code }}
          onPress={() => select(code)}
          style={[styles.choice, language === code && styles.active]}
        >
          <Text style={[type.label, language === code && styles.selected]}>
            {code === 'en' ? 'English' : 'Español'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

export function micName(mic: Microphone | undefined, t: Copy) {
  if (!mic) return t.auto;
  if (mic.kind !== 'builtIn') return mic.name;
  const names: Record<string, string> = { bottom: t.bottomMic, top: t.topMic, front: t.frontMic, back: t.rearMic };
  return names[mic.name] ?? mic.name;
}

// Expo can wrap native exceptions with the module and method names.
const errors: Record<string, keyof Copy> = {
  LC_NO_CAMERA: 'noCamera',
  LC_CAMERA: 'cameraError',
  LC_FORMAT: 'formatError',
  LC_MIC: 'micError',
  LC_MIC_MISSING: 'micMissing',
  LC_ENCODER: 'encoderError',
  LC_NETWORK: 'networkError',
  LC_PORT_BUSY: 'portBusy',
  LC_CAPTURE: 'captureError',
};
export function streamError(message: string, t: Copy) {
  const code = message.match(/\bLC_[A-Z_]+\b/)?.[0];
  return t[errors[code ?? ''] ?? 'unknownError'];
}

const styles = StyleSheet.create({
  preferences: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    columnGap: space.xl,
  },
  link: { minHeight: size.control, justifyContent: 'center' },
  picker: {
    alignSelf: 'center',
    flexDirection: 'row',
    backgroundColor: color.control,
    borderRadius: radius.md,
    padding: space.xxs,
    marginVertical: space.sm,
  },
  choice: {
    minHeight: size.control,
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: radius.md - space.xxs,
    paddingHorizontal: space.xl,
  },
  active: { backgroundColor: color.accent },
  selected: { color: color.onAccent },
});
