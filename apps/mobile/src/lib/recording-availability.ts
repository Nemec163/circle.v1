export function getCameraUnavailableMessage(
  platformOs: string,
  isPhysicalDevice = false,
) {
  if (platformOs === 'ios' && isPhysicalDevice) {
    return 'Camera recording could not be started on this iPhone runtime.';
  }

  if (platformOs === 'ios') {
    return 'Camera recording is unavailable in iOS Simulator. Use a physical iPhone for the native recording flow.';
  }

  if (platformOs === 'android') {
    return 'Camera recording is unavailable in this Android runtime. Use a physical device or emulator setup with camera passthrough.';
  }

  return 'Camera recording is unavailable in this runtime.';
}

export function shouldProbeCameraAvailability(
  platformOs: string,
  isPhysicalDevice: boolean,
) {
  return platformOs === 'web' || !isPhysicalDevice;
}
