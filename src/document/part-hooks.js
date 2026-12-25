// Calls from the Part document into the viewport and panels, filled in by ui/part-ui.js. Keeping them
// here lets document/part.js stay free of DOM and three.js imports (and of import cycles).
export const partHooks = { enter() { }, leave() { }, redraw() { }, enterSketch() { }, exitSketch() { }, sketchOn() { }, rightClick() { return false; }, viewMenu() { }, rebuild() { }, fit() { }, beforePush() { } };
// beforePush: called before every Part Undo push (pushPartUndo). The Modify box of a dimension uses it to close itself
// before anything other than its own tries changes the part (an API call, another command), so such a change is
// never folded into the box's one step nor taken back by its Cancel (C91).
