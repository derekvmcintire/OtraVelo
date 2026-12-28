interface ImportedRideCapabilities {
  readonly validCourseGeometry: boolean;
  readonly validPower: boolean;
  readonly validTiming?: boolean;
}

interface ImportedRideOptions {
  readonly freeRide: boolean;
  readonly replay: boolean;
}

export function getImportedRideOptions(capabilities: ImportedRideCapabilities): ImportedRideOptions {
  return {
    freeRide: capabilities.validCourseGeometry,
    replay: capabilities.validPower && capabilities.validTiming === true,
  };
}
