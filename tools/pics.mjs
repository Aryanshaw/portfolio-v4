import sharp from "sharp"; const d = process.argv[2];
await Promise.all([["melina_studio","melina"],["vindex","vindex"],["oldguy","oldguy"],["tva","tva"]].map(([a,b])=>sharp(`${d}/${a}.png`).resize(1200,675,{fit:"cover",position:"top"}).webp({quality:82}).toFile(`public/p/${b}.webp`)));
await Promise.all([0,1,2,3,4,5,6,7].map((i)=>sharp(`${d}/s${i}.jpeg`).rotate().resize(1000,1360,{fit:"inside"}).webp({quality:80}).toFile(`public/d/${i}.webp`)));
