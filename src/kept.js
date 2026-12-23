'use strict';
/* a Map with a limit, for what can be had again: past it, the one that was put in first goes */
module.exports = class Kept extends Map {
  constructor(most) { super(); this.most = most; }
  set(k, v) { super.set(k, v); if (this.size > this.most) this.delete(this.keys().next().value); return this; }
};
