import * as fabric from "fabric";

const path = new fabric.Path('M 0 0 L 100 100 Q 200 200 300 300', {
  fill: '',
  stroke: 'red',
  strokeWidth: 5,
  left: 100,
  top: 100
});

console.log(JSON.stringify(path.toJSON(), null, 2));
