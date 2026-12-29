// The home map background picture's pixel size (pinewood-map-left-cleared): plain grass everywhere;
// the owner had everything left of his marked line (mine, pond, roads, scenery) painted out.
export const MAP_ART = { width: 1400, height: 1281 };
// The draggable world at 20 px per metre (owner requests): 110 m across (the old picture's 70 m plus
// 20 m and then another 20 m on the right) and 20 m taller than the picture, split evenly above and below it.
// WORLD_ORIGIN is where the old picture's top-left corner sits in the world, so everything keeps its place.
export const WORLD_ORIGIN = { x: 0, y: 200 };
export const WORLD = { width: 2200, height: MAP_ART.height + 400 };
// The box whose centre the map leans about. It stays the 90 m world the ground picture was painted
// for, so widening the world never slants the castle.
export const TILT_BOX = { width: 1800, height: MAP_ART.height + 400 };
