import type { ExpoConfig } from 'expo/config';
// The .ts extension lets Expo's config loader find the file; Metro and tsc accept it too.
import { night } from './src/theme/design/plotdeck.ts';

const VALID_VARIANTS = ['development', 'preview-sim', 'preview-live'];
const rawVariant = process.env['APP_ENV'];
const variant =
  typeof rawVariant === 'string' && VALID_VARIANTS.includes(rawVariant) ? rawVariant : 'preview-sim';
const easProjectId = process.env['EAS_PROJECT_ID'];
const MICROPHONE_USE = 'PlotDeck listens only when you tap Listen for a local fishing command.';

const config: ExpoConfig = {
  name: variant === 'development' ? 'PlotDeck Dev' : 'PlotDeck',
  slug: 'plotdeck',
  version: '0.1.0',
  scheme: 'plotdeck',
  orientation: 'default',
  icon: './assets/images/icon.png',
  userInterfaceStyle: 'light',
  ios: {
    bundleIdentifier: 'app.plotdeck.mobile',
    appleTeamId: '6M5G96XW2T',
    supportsTablet: true,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSLocalNetworkUsageDescription: "PlotDeck checks advertised Garmin services only when you tap Start discovery.",
      NSBonjourServices: ["_services._dns-sd._udp", "_http._tcp"],
    },
  },
  android: {
    package: variant === 'development' ? 'app.plotdeck.mobile.dev' : 'app.plotdeck.mobile',
    adaptiveIcon: {
      foregroundImage: './assets/images/adaptive-icon.png',
      backgroundColor: night.canvas,
    },
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      {
        image: './assets/images/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: night.canvas,
      },
    ],
    '@maplibre/maplibre-react-native',
    [
      'expo-speech-recognition',
      {
        microphonePermission: MICROPHONE_USE,
        speechRecognitionPermission: 'PlotDeck uses on-device speech recognition only for local fishing commands.',
        androidSpeechServicePackages: ['com.google.android.googlequicksearchbox'],
      },
    ],
    [
      'expo-location',
      {
        // Foreground only: no background location, foreground service or motion permission.
        locationWhenInUsePermission:
          'PlotDeck shows your position on the plotting sheet, records trip tracks and stamps catches while the app is open.',
        locationAlwaysAndWhenInUsePermission: false,
        locationAlwaysPermission: false,
        isIosBackgroundLocationEnabled: false,
        isAndroidBackgroundLocationEnabled: false,
        isAndroidForegroundServiceEnabled: false,
      },
    ],
    [
      'expo-image-picker',
      {
        // Asked only when the user taps Take photo / Choose photo on a catch. Not `false` for the
        // microphone: that blocks RECORD_AUDIO app-wide and breaks voice commands; same wording instead.
        cameraPermission: 'PlotDeck uses the camera only when you tap Take photo on a catch; the photo stays on this phone.',
        photosPermission: 'PlotDeck reads a photo only when you tap Choose photo on a catch; the copy stays on this phone.',
        microphonePermission: MICROPHONE_USE,
      },
    ],
  ],
  extra: {
    buildMode: variant,
    eas: { projectId: easProjectId ?? '43b1bef8-1106-40b2-8a7e-23dd19a47fb0' },
  },
};

export default config;

