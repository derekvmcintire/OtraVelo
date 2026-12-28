import { indexRoute } from './route';
import type { Route } from './route';

interface BuiltInCourse {
  readonly id: string;
  readonly name: string;
  readonly provenance: 'original synthetic course';
  readonly route: Route;
}

export function getDefaultCourse(): BuiltInCourse {
  // Juniper Loop uses original synthetic coordinates and elevations.
  const route = indexRoute([
    { latitudeDeg: 0, longitudeDeg: 0, elevationM: 40 },
    { latitudeDeg: 0.0004, longitudeDeg: 0, elevationM: 41 },
    { latitudeDeg: 0.0008, longitudeDeg: 0, elevationM: 43 },
    { latitudeDeg: 0.0011, longitudeDeg: 0.0003, elevationM: 46 },
    { latitudeDeg: 0.0012, longitudeDeg: 0.0008, elevationM: 49 },
    { latitudeDeg: 0.001, longitudeDeg: 0.0013, elevationM: 51 },
    { latitudeDeg: 0.0006, longitudeDeg: 0.0015, elevationM: 50 },
    { latitudeDeg: 0.0002, longitudeDeg: 0.0014, elevationM: 47 },
    { latitudeDeg: -0.0001, longitudeDeg: 0.001, elevationM: 44 },
    { latitudeDeg: -0.0002, longitudeDeg: 0.0005, elevationM: 42 },
    { latitudeDeg: 0, longitudeDeg: 0, elevationM: 40 },
  ]);
  if (!route.ok) throw new Error(`Invalid built-in Juniper Loop course (${route.error.code})`);
  return {
    id: 'juniper-loop',
    name: 'Juniper Loop',
    provenance: 'original synthetic course',
    route: route.value,
  };
}
