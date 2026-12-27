import {test,expect} from '@playwright/test';
import {Triangle,Vector3} from 'three';
import {createSheet} from '../src/game/FoldingSheet';

test('folds preserve the area of the sheet and printed stripes',()=>{
  const {paper,update} = createSheet();
  for(let tick=0;tick<=130;tick++){
    update(tick/10);
    const g = paper.geometry;
    const vertex = (i:number)=>new Vector3().fromBufferAttribute(g.attributes.position,i);
    let area = 0;
    for(let i=0;i<g.drawRange.count;i+=3){
      area += new Triangle(vertex(i),vertex(i+1),vertex(i+2)).getArea();
    }
    expect(area).toBeCloseTo(2*3 + 2*.055*.358,5);
  }
  paper.geometry.dispose();
  paper.material.dispose();
});
