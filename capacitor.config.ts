const config = {
  appId: 'com.scribepad.app',
  appName: 'ScribePad',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 1200,
      backgroundColor: '#f9f9f8',
      showSpinner: false,
    },
  },
};

export default config;
