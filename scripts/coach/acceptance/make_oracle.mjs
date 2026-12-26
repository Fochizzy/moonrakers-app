import fs from 'fs';import {simulate,oracle} from './sim.mjs';import * as C from './calib.mjs';
const pool=[];for(let s=1;s<=600;s++){const g=simulate(300000+s),o=oracle(g,800);pool.push({F:o.slice(0,-1).map(f=>f.map(v=>+v.toFixed(4))),w:g.winner});}
fs.writeFileSync(new URL('oracle_pool.json',import.meta.url),JSON.stringify(pool));console.log('oracle own gap on all 600 (should be near 0)',C.gap(pool).toFixed(2));for(const n of[9,10,24,34,100,300])console.log(n,C.dist(C.resample(pool,n,2000)));
