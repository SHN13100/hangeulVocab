// A class is selected once per page; navigating to another class starts a fresh context.
let active = null;
export const currentClass = () => active;
export function setClass(value) {
  active = Object.freeze({...value, l1:Object.freeze({...value.l1}), l2:Object.freeze({...value.l2}), features:Object.freeze({...value.features})});
  return active;
}
export const hasFeature = feature => active?.features[feature] === true;
export const progressKey = (base,id) => `${base}:class:${id}`;
