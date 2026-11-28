// Sorteos que publica la Redacción. Se puede agregar o quitar uno sin tocar la base de datos.
export type LotteryDraw = { key: string; lottery: string; name: string };

export const LOTTERY_DRAWS: LotteryDraw[] = [
  { key: "nacional-gana-mas", lottery: "Lotería Nacional", name: "Gana Más" },
  { key: "nacional-noche", lottery: "Lotería Nacional", name: "Lotería Nacional" },
  { key: "leidsa-quiniela", lottery: "Leidsa", name: "Quiniela Palé" },
  { key: "leidsa-pega3", lottery: "Leidsa", name: "Pega 3 Más" },
  { key: "leidsa-loto-pool", lottery: "Leidsa", name: "Loto Pool" },
  { key: "leidsa-super-kino", lottery: "Leidsa", name: "Super Kino TV" },
  { key: "leidsa-loto", lottery: "Leidsa", name: "Loto · Super Loto Más" },
  { key: "loteka-quiniela", lottery: "Loteka", name: "Quiniela Loteka" },
  { key: "loteka-megachances", lottery: "Loteka", name: "MegaChances" },
  { key: "real-quiniela", lottery: "Lotería Real", name: "Quiniela Real" },
  { key: "real-loto", lottery: "Lotería Real", name: "Loto Real" },
  { key: "primera-dia", lottery: "La Primera", name: "La Primera Día" },
  { key: "primera-noche", lottery: "La Primera", name: "La Primera Noche" },
  { key: "suerte-dia", lottery: "La Suerte", name: "La Suerte Mediodía" },
  { key: "suerte-tarde", lottery: "La Suerte", name: "La Suerte Tarde" },
  { key: "lotedom-quiniela", lottery: "LoteDom", name: "Quiniela LoteDom" },
  { key: "anguila-manana", lottery: "Anguila", name: "Anguila Mañana" },
  { key: "anguila-mediodia", lottery: "Anguila", name: "Anguila Mediodía" },
  { key: "anguila-tarde", lottery: "Anguila", name: "Anguila Tarde" },
  { key: "anguila-noche", lottery: "Anguila", name: "Anguila Noche" },
  { key: "king-dia", lottery: "King Lottery", name: "King Lottery Día" },
  { key: "king-noche", lottery: "King Lottery", name: "King Lottery Noche" },
  { key: "florida-dia", lottery: "Americanas", name: "Florida Día" },
  { key: "florida-noche", lottery: "Americanas", name: "Florida Noche" },
  { key: "newyork-tarde", lottery: "Americanas", name: "New York Tarde" },
  { key: "newyork-noche", lottery: "Americanas", name: "New York Noche" },
];

export const LOTTERY_GROUPS = [...new Set(LOTTERY_DRAWS.map((draw) => draw.lottery))];
export const drawByKey = (key: string) => LOTTERY_DRAWS.find((draw) => draw.key === key);

/** Convierte "5 23 07" o "05-23-7" en ["05","23","07"]. Devuelve null si no es válido. */
export function parseLotteryNumbers(raw: string): string[] | null {
  const parts = String(raw).split(/[^0-9]+/).filter(Boolean);
  if (!parts.length || parts.length > 20 || parts.some((part) => part.length > 2)) return null;
  return parts.map((part) => part.padStart(2, "0"));
}
