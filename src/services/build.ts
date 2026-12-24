import { Capacitor } from "@capacitor/core";

/** Which copy this is: the development one (installed by hand, or the preview in a browser), or the one from Google Play.
    Only the development copy has the updater, so its plugin tells them apart. */
export const isDev = () => !Capacitor.isNativePlatform() || Capacitor.isPluginAvailable("JaskFitUpdater");
