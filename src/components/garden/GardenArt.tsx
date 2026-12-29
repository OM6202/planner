import type { GardenGrowthStage, GardenPlantSpeciesId } from '../../types/planner';

export type GardenDecorationId =
  | 'pebble_path'
  | 'stone_lantern'
  | 'ceramic_teacup'
  | 'garden_bench'
  | 'wind_chime'
  | 'butterfly_arch';

export interface GardenDecorationDefinition {
  id: GardenDecorationId;
  name: string;
  unlockLevel: number;
  description: string;
}

export const DECORATION_CATALOG: readonly GardenDecorationDefinition[] = [
  {
    id: 'pebble_path',
    name: 'Moss Pebble Path',
    unlockLevel: 1,
    description: 'Smooth warm river stones framing your garden edge.',
  },
  {
    id: 'ceramic_teacup',
    name: 'Ceramic Teacup',
    unlockLevel: 2,
    description: 'A quiet morning matcha cup resting by the blooms.',
  },
  {
    id: 'stone_lantern',
    name: 'Stone Lantern',
    unlockLevel: 3,
    description: 'A soft cream courtyard lantern glowing warmly at dusk.',
  },
  {
    id: 'garden_bench',
    name: 'Timber Bench',
    unlockLevel: 4,
    description: 'A cozy wooden seat for pause and reflection.',
  },
  {
    id: 'wind_chime',
    name: 'Glass Wind Chime',
    unlockLevel: 5,
    description: 'Delicate pastel chimes swaying gently with the breeze.',
  },
  {
    id: 'butterfly_arch',
    name: 'Butterfly Arch',
    unlockLevel: 7,
    description: 'An airy floral trellis celebrating a thriving sanctuary.',
  },
] as const;

export const DECORATION_MAP: Record<GardenDecorationId, GardenDecorationDefinition> =
  DECORATION_CATALOG.reduce(
    (acc, d) => {
      acc[d.id] = d;
      return acc;
    },
    {} as Record<GardenDecorationId, GardenDecorationDefinition>
  );

const SPECIES_COLORS: Record<GardenPlantSpeciesId, { stem: string; leaf: string; petal: string; petalLight: string; center: string }> = {
  lavender_sprig: { stem: '#5C8D73', leaf: '#7FB298', petal: '#8E78DB', petalLight: '#C5B8F5', center: '#EFEBF9' },
  mint_fern: { stem: '#3A7F63', leaf: '#5BB693', petal: '#88D4B7', petalLight: '#C5ECDC', center: '#2F8D6A' },
  sky_bellflower: { stem: '#4F846E', leaf: '#77B096', petal: '#5B9AD1', petalLight: '#A9D1F5', center: '#F7F0DF' },
  honey_sunflower: { stem: '#558761', leaf: '#79B084', petal: '#E0AA47', petalLight: '#F4D58D', center: '#7F5C1E' },
  sakura_blossom: { stem: '#7A5E58', leaf: '#85B395', petal: '#DC7CA0', petalLight: '#F6C6D8', center: '#F4D58D' },
  clover_cluster: { stem: '#3E8A6A', leaf: '#62B892', petal: '#4FA381', petalLight: '#AEE1C9', center: '#E3F4EC' },
  peony_bud: { stem: '#4E8268', leaf: '#73AC8D', petal: '#C9638B', petalLight: '#F2BDD2', center: '#F4D58D' },
  moon_lily: { stem: '#5C7E85', leaf: '#85A8B0', petal: '#B9A7F8', petalLight: '#ECE8FB', center: '#F4D58D' },
};

export function PlantArtwork({
  speciesId,
  stage,
  resting = false,
  size = 84,
}: {
  speciesId: GardenPlantSpeciesId;
  stage: GardenGrowthStage;
  resting?: boolean;
  size?: number;
}) {
  const c = SPECIES_COLORS[speciesId];
  const opacity = resting ? 0.72 : 1;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 96"
      fill="none"
      aria-hidden="true"
      className={!resting && stage !== 'seed' ? 'garden-sway' : undefined}
      style={{ opacity }}
    >
      {/* Ground soil mound */}
      <ellipse cx="48" cy="81" rx="26" ry="7" fill="currentColor" className="text-[#C8B8A2]/50 dark:text-[#443C38]/70" />
      <ellipse cx="48" cy="80" rx="19" ry="4.5" fill="currentColor" className="text-[#9E846C]/45 dark:text-[#5B4D42]/70" />

      {stage === 'seed' && (
        <g>
          <ellipse cx="43" cy="76" rx="4.5" ry="3.2" transform="rotate(-18 43 76)" fill="#B68B56" />
          <ellipse cx="52" cy="77" rx="4" ry="2.8" transform="rotate(20 52 77)" fill="#9E7442" />
          <path d="M48 74C48 69 51 66 53 65" stroke={c.stem} strokeWidth="2.2" strokeLinecap="round" />
          <circle cx="53.5" cy="64.5" r="2.2" fill={c.leaf} />
        </g>
      )}

      {stage === 'sprout' && (
        <g>
          <path d="M48 79C48 68 47 60 48 52" stroke={c.stem} strokeWidth="3.2" strokeLinecap="round" />
          <path d="M48 65C40 62 34 55 37 49C43 49 47 56 48 65Z" fill={c.leaf} />
          <path d="M48 62C56 59 62 52 59 46C53 46 49 53 48 62Z" fill={c.stem} fillOpacity="0.88" />
          <circle cx="48" cy="49" r="3" fill={c.petalLight} />
        </g>
      )}

      {stage === 'bud' && (
        <g>
          <path d="M48 80C48 64 46 50 48 35" stroke={c.stem} strokeWidth="3.5" strokeLinecap="round" />
          <path d="M48 69C38 66 31 58 34 51C42 51 47 58 48 69Z" fill={c.leaf} />
          <path d="M48 64C58 61 65 53 62 46C54 46 49 54 48 64Z" fill={c.leaf} fillOpacity="0.92" />
          <path d="M47 54C39 49 36 41 40 37C45 38 47 45 47 54Z" fill={c.stem} fillOpacity="0.85" />
          {/* Closed pastel bud */}
          <ellipse cx="48" cy="31" rx="8.5" ry="11.5" fill={c.petal} />
          <path d="M48 20C43 24 42 33 48 41C54 33 53 24 48 20Z" fill={c.petalLight} />
          <path d="M40 37C43 41 53 41 56 37C52 34 44 34 40 37Z" fill={c.stem} />
        </g>
      )}

      {stage === 'bloom' && (
        <g>
          <path d="M48 80C48 62 46 48 48 32" stroke={c.stem} strokeWidth="3.8" strokeLinecap="round" />
          <path d="M48 70C36 67 28 59 31 51C40 51 46 59 48 70Z" fill={c.leaf} />
          <path d="M48 65C60 62 68 54 65 46C56 46 50 54 48 65Z" fill={c.leaf} fillOpacity="0.92" />

          {speciesId === 'lavender_sprig' ? (
            <g>
              <path d="M37 78C36 64 33 50 30 39" stroke={c.stem} strokeWidth="2.4" strokeLinecap="round" />
              <path d="M59 78C60 64 63 50 66 39" stroke={c.stem} strokeWidth="2.4" strokeLinecap="round" />
              {[22, 28, 34, 40, 46].map((y, i) => (
                <g key={y}>
                  <ellipse cx={45} cy={y} rx="5" ry="3.2" transform={`rotate(-20 45 ${y})`} fill={i % 2 === 0 ? c.petal : c.petalLight} />
                  <ellipse cx={51} cy={y + 2} rx="5" ry="3.2" transform={`rotate(20 51 ${y + 2})`} fill={i % 2 === 0 ? c.petalLight : c.petal} />
                </g>
              ))}
              <ellipse cx="30" cy="36" rx="4.5" ry="7" fill={c.petal} />
              <ellipse cx="66" cy="36" rx="4.5" ry="7" fill={c.petalLight} />
              <ellipse cx="48" cy="17" rx="4" ry="5.5" fill={c.petalLight} />
            </g>
          ) : speciesId === 'mint_fern' ? (
            <g>
              {[
                { x: 48, y: 20, r: 0 },
                { x: 35, y: 31, r: -35 },
                { x: 61, y: 31, r: 35 },
                { x: 32, y: 45, r: -50 },
                { x: 64, y: 45, r: 50 },
              ].map((leaf, i) => (
                <ellipse
                  key={i}
                  cx={leaf.x}
                  cy={leaf.y}
                  rx="11"
                  ry="6.5"
                  transform={`rotate(${leaf.r} ${leaf.x} ${leaf.y})`}
                  fill={i % 2 === 0 ? c.petal : c.leaf}
                />
              ))}
              <circle cx="48" cy="34" r="7" fill={c.petalLight} />
              <circle cx="48" cy="34" r="3.5" fill={c.center} />
            </g>
          ) : speciesId === 'sky_bellflower' ? (
            <g>
              <path d="M48 40C42 30 34 26 28 31" stroke={c.stem} strokeWidth="2.4" strokeLinecap="round" />
              <path d="M48 42C54 32 62 28 68 33" stroke={c.stem} strokeWidth="2.4" strokeLinecap="round" />
              <path d="M20 38C22 29 28 28 33 34C31 39 24 41 20 38Z" fill={c.petal} />
              <path d="M76 40C74 31 68 30 63 36C65 41 72 43 76 40Z" fill={c.petalLight} />
              <path d="M38 34C38 22 48 16 58 22C58 31 53 38 48 40C43 38 38 37 38 34Z" fill={c.petal} />
              <path d="M41 34C41 26 48 21 55 25C54 31 51 36 48 37C45 36 42 35 41 34Z" fill={c.petalLight} />
              <circle cx="48" cy="33" r="3.2" fill={c.center} />
            </g>
          ) : (
            <g>
              {/* Classic radiant pastel blossom */}
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, idx) => (
                <ellipse
                  key={deg}
                  cx="48"
                  cy="20"
                  rx={speciesId === 'honey_sunflower' ? '6.2' : '8.5'}
                  ry={speciesId === 'honey_sunflower' ? '13.5' : '11.5'}
                  transform={`rotate(${deg} 48 33)`}
                  fill={idx % 2 === 0 ? c.petal : c.petalLight}
                />
              ))}
              <circle cx="48" cy="33" r="8.5" fill={c.center} />
              <circle cx="48" cy="33" r="5" fill={c.petalLight} fillOpacity="0.45" />
            </g>
          )}
        </g>
      )}
    </svg>
  );
}

export function DecorationArtwork({
  id,
  size = 44,
}: {
  id: GardenDecorationId;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden="true">
      {id === 'pebble_path' && (
        <g>
          <ellipse cx="14" cy="32" rx="8" ry="5" fill="#C7C1B8" />
          <ellipse cx="28" cy="27" rx="9" ry="5.5" fill="#D9D3C7" />
          <ellipse cx="36" cy="35" rx="6.5" ry="4" fill="#B9B2A7" />
          <circle cx="21" cy="24" r="3" fill="#89BFA5" />
          <circle cx="33" cy="22" r="2.2" fill="#89BFA5" />
        </g>
      )}
      {id === 'ceramic_teacup' && (
        <g>
          <ellipse cx="24" cy="36" rx="14" ry="4" fill="#D6D1E6" />
          <path d="M13 21H35V28C35 33 30 36 24 36C18 36 13 33 13 28V21Z" fill="#EFEBF9" stroke="#735BC4" strokeWidth="1.8" />
          <ellipse cx="24" cy="21" rx="11" ry="3.2" fill="#8BC4A7" />
          <path d="M35 23C39 23 39 30 34 30" stroke="#735BC4" strokeWidth="1.8" strokeLinecap="round" />
          <path d="M21 15C21 13 22 12 22 10" stroke="#9B93B0" strokeWidth="1.5" strokeLinecap="round" />
          <path d="M27 16C27 14 28 13 28 11" stroke="#9B93B0" strokeWidth="1.5" strokeLinecap="round" />
        </g>
      )}
      {id === 'stone_lantern' && (
        <g>
          <rect x="16" y="34" width="16" height="5" rx="2" fill="#CFC8BE" />
          <rect x="20" y="25" width="8" height="10" rx="1.5" fill="#DFD9D0" />
          <rect x="17" y="17" width="14" height="9" rx="2" fill="#F4D58D" stroke="#A67B2F" strokeWidth="1.4" />
          <path d="M12 18L24 9L36 18H12Z" fill="#B8B1A6" />
          <circle cx="24" cy="21.5" r="2.6" fill="#FFF7DE" />
        </g>
      )}
      {id === 'garden_bench' && (
        <g>
          <rect x="8" y="17" width="32" height="5" rx="2" fill="#C79E74" />
          <rect x="8" y="24" width="32" height="5" rx="2" fill="#B98D61" />
          <rect x="11" y="29" width="4" height="10" rx="1" fill="#7D5C3B" />
          <rect x="33" y="29" width="4" height="10" rx="1" fill="#7D5C3B" />
          <path d="M12 17V30M36 17V30" stroke="#7D5C3B" strokeWidth="2.2" />
        </g>
      )}
      {id === 'wind_chime' && (
        <g>
          <line x1="24" y1="6" x2="24" y2="12" stroke="#7B758A" strokeWidth="1.6" />
          <path d="M16 18C16 13.5 19.6 10 24 10C28.4 10 32 13.5 32 18H16Z" fill="#A9D1F5" stroke="#3F7FB8" strokeWidth="1.5" />
          <line x1="24" y1="18" x2="24" y2="29" stroke="#3F7FB8" strokeWidth="1.4" />
          <rect x="20" y="29" width="8" height="13" rx="2" fill="#FAE8EF" stroke="#C0567E" strokeWidth="1.3" />
          <circle cx="24" cy="34" r="1.8" fill="#C0567E" />
        </g>
      )}
      {id === 'butterfly_arch' && (
        <g>
          <path d="M10 39V22C10 13.5 16.3 8 24 8C31.7 8 38 13.5 38 22V39" stroke="#5E9E7F" strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="15" cy="14" r="3" fill="#F2BDD2" />
          <circle cx="33" cy="14" r="3" fill="#C5B8F5" />
          <circle cx="24" cy="9" r="3.2" fill="#F4D58D" />
          <path d="M22 25C19 22 17 25 21 27C18 29 21 31 23 28" fill="#B5A3F7" />
          <path d="M26 25C29 22 31 25 27 27C30 29 27 31 25 28" fill="#B5A3F7" />
        </g>
      )}
    </svg>
  );
}
