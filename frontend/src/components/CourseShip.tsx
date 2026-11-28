import type { CSSProperties } from 'react';

const shipDesigns = [
  {
    art: `
      ......AA......
      ......AA......
      .....AAAA.....
      .....LASS.....
      .....LSSS.....
      ....LLLLSS....
      ....LDDWSS....
      ....LDTWSS....
      ....LDTWSS....
      ....LLLWSS....
      ....LLLLSS....
      ...ALLLLSSA...
      ...ASAAASSA...
      ..AASAAASSAA..
      ..AALSLLSSAA..
      .AA.LSLLSS.AA.
      .AA..SLLS..AA.
      .....DDDD.....
    `,
    engines: [7],
    tilt: 26,
  },
  {
    art: `
      .......LL.......
      ......LLLL......
      ......LTTS......
      .....LLWTSS.....
      .....LLWTSS.....
      .....LLLWSS.....
      ....LLLLWSSS....
      ....LLLLWSSS....
      ...ALLLLLSSSA...
      ...ALLLLLSSSA...
      ..AALLLLLSSSAA..
      ..AAALLLLSSAAA..
      .AAAAALLSSAAAAA.
      .ASSAADDDDAASSA.
      AASSASSDDSSASSAA
      AADDAASDDSTAADDA
    `,
    engines: [3, 13],
    tilt: 31,
  },
  {
    art: `
      ......LLLL......
      .....LLWWLS.....
      ....LLDTTWSS....
      ....LLDTTWSS....
      ....LLLLSSSS....
      ...ALSSSSSSSA...
      ..AALLWWSSSSAA..
      ..AALLWWSSSSAA..
      .AAALLLLSSSSAAA.
      .ASTLAASSSAATSA.
      AASTLAASSSAATSAA
      AASSLSSSSSSASSAA
      .DDSLLLSSSSSDD..
      ....DDSDDDD.....
    `,
    engines: [6, 10],
    tilt: 17,
  },
  {
    art: `
      .......LT.......
      .......LT.......
      ......LLTS......
      .......LS.......
      .....LLLSSS.....
      ...LLLLWWSSSS...
      ..LLLWTTTWWSSS..
      .AAALLWWWWSSAAA.
      AASSAAALLAAASSAA
      AASSTTTDDTTTSSAA
      .AAASSSSSSSAAA..
      ..AAADSDDAAA....
      ....DDDDDDDD....
    `,
    engines: [8],
    tilt: 37,
  },
  {
    art: `
      ...AA......AA...
      ...LA......AS...
      ..LLA......ASS..
      ..LAA..LL..AAS..
      ..LSA.LTLS.ASS..
      ..LSALLTSSASSS..
      ..LSSLLWSSSSSS..
      ..LAALLWSSAASS..
      ..LAALLWSSAASS..
      ..LSSLLWSSSSSS..
      ..LSSALASASSSS..
      ..AAASSSSSSAAA..
      ..DDDLSSSSLDDD..
      .....DDDDDD.....
    `,
    engines: [3, 13],
    tilt: 22,
  },
];

const paints = ['#f65b72', '#53a9fc', '#d89b45', '#a983ef', '#4bc6a8'];
const materials: Record<string, string> = {
  A: 'var(--ship-paint)',
  L: '#fff0d9',
  S: 'var(--ship-shade)',
  D: '#352640',
  W: '#bfe9f4',
  T: '#47d2d9',
};
const pixel = 5;
const sprites = shipDesigns.map(({ art, engines, tilt }) => {
  const rows = art.trim().split('\n').map((row) => row.trim());
  return {
    engines: engines.map((port) => ({
      left: port * pixel,
      top: rows.reduce((last, row, y) => row[port] === '.' ? last : y * pixel, 0),
    })),
    tilt,
    width: rows[0].length * pixel,
    height: rows.length * pixel,
    pixels: rows.flatMap((row, y) => [...row].flatMap((cell, x) => {
      const color = materials[cell];
      return color ? [`${x * pixel}px ${y * pixel}px ${color}`] : [];
    })).join(', '),
  };
});

export function CourseShip({ design = 0, isNew = false }: { design?: number; isNew?: boolean }) {
  const sprite = sprites[design % sprites.length];
  const paint = paints[(design + Math.floor(design / sprites.length)) % paints.length];
  return (
    <span className="course-ship-bay" aria-hidden="true">
      <span className="course-ship-sprite" style={{
        width: sprite.width,
        height: sprite.height,
        rotate: `${sprite.tilt}deg`,
        '--ship-paint': isNew ? 'var(--color-ace-strong)' : paint,
      } as CSSProperties}>
        {sprite.engines.map((port) => (
          <span key={port.left} className="course-ship-engines" style={port} />
        ))}
        <span className="course-ship-pixels" style={{ boxShadow: sprite.pixels }} />
      </span>
    </span>
  );
}
