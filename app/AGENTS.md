Ver `../AGENTS.md` para el proyecto completo.

## Expo cambia en cada SDK

Antes de usar una API de Expo, EAS o React Native, revisa la versión de `expo` en `package.json` y consulta https://docs.expo.dev/llms.txt. No confíes en lo que recuerdas.

- Dependencias: `pnpm exec expo install <paquete>`.
- Typecheck: `pnpm exec tsc --noEmit`. Diagnóstico: `pnpm dlx expo-doctor`.
- EAS: `pnpm dlx eas-cli <comando>`.
- `ios/` y `android/` se generan (CNG). No los crees ni edites a mano: configura en `app.json`.
- Es una sola pantalla; no hace falta Expo Router.
