# Dependencias — Fase 1
Fecha: 2026-11-16.

## Cambios
Se actualizaron dependencias dentro de sus rangos para corregir Mongoose, Zod, Express/body-parser, Vite, Vitest, ESLint y concurrently/shell-quote. No se ejecutaron npm audit fix ni npm audit fix --force.
Expo se actualizó incrementalmente 57→58 usando expo install y expo install --fix; React Native quedó en 0.88.1 y Router en 58.0.31.
El override expo-router ~58.0.31 alinea el peer de la CLI (rango *) con la versión móvil. npm install por sí solo conservaba el peer 57 en el lockfile; npm update expo-router lo resolvió. No se aplicó un override incompatible ESM sobre el decodificador antiguo.
La resolución de React en Vite usa el package.json del módulo en el contexto Web, sin depender de una ubicación física de hoisting.
Se requiere Node 22.16 o posterior; las workflows usan .nvmrc.

## Evidencia
La última actualización npm reportó 3 vulnerabilidades moderadas, cero altas y cero críticas. npm ci completo pasó con el lockfile actualizado (961 paquetes).
La exportación Android con SDK 58 pasó (1295 módulos). Esto verifica bundling, no instalación ni funcionamiento en un dispositivo.
El typecheck detectó un cambio de ref de TextInput; se corrigió usando ComponentRef y el typecheck móvil pasó.

## Riesgo residual
Las moderadas corresponden al árbol Expo/fingerprint/minimatch. No se aceptó la sugerencia automática de bajar Expo a SDK 52. Es una dependencia de herramientas de fingerprint, no una entrada HTTP del ERP. Debe revisarse el parche compatible del proveedor y mantener los repositorios de build como fuentes confiables.
Ningún resultado de npm audit --offline se considera evidencia de ausencia de vulnerabilidades: solo son válidas las consultas en línea.

## Referencias
- https://docs.expo.dev/workflow/upgrading-expo-sdk-walkthrough/
- https://expo.dev/changelog/sdk-58
- https://github.com/advisories/GHSA-g3hv-75wg-m249

## Compatibilidad Android
Los APK existentes permanecen intactos y corresponden al SDK anterior. Será necesario generar un nuevo development/release build y probarlo en dispositivo antes de distribuir la app actualizada. No se ejecutó despliegue ni subida a tiendas.
