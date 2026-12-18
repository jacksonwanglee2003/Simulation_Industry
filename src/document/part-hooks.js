// Calls from the Part document into the viewport and panels, filled in by ui/part-ui.js. Keeping them
// here lets document/part.js stay free of DOM and three.js imports (and of import cycles).
export const partHooks = { enter() { }, leave() { }, redraw() { }, enterSketch() { }, exitSketch() { }, sketchOn() { }, rightClick() { return false; }, viewMenu() { }, rebuild() { }, fit() { } };
