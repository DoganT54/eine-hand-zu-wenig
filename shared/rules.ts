// Alle Zahlen für die Balance an einem Ort. Wasser: 100 = ein Raum ganz voll.
export const RULES = {
  tripSeconds: 480, // 8 Minuten Fahrt bis zum Hafen

  leakFlow: 1.3, // Wasser pro Sekunde und Leck
  repairSeconds: 4,
  maxLeaks: 10,
  pumpFlow: 2.6, // die ganze Pumpe, verteilt auf alle Räume
  hatchFlow: 0.08, // Anteil, der pro Sekunde durch eine Leiterluke nach unten läuft
  doorFlow: 0.12, // Ausgleich pro Sekunde durch eine Tür
  loseAt: 0.85, // Anteil des Bootsvolumens, bei dem es sinkt
  maxItems: 12,

  valveFlow: 14, // offenes Ventil
  fireGrow: 0.04, // Feuer wächst von 0 bis 1
  fireSpread: 14, // Sekunden, bis ein großes Feuer überspringt
  extinguish: 0.45, // Löscher pro Sekunde
  drown: 0.35, // Wasser löscht pro Sekunde ...
  drownAt: 30, // ... ab diesem Wasserstand
  maxFiresPerRoom: 3,
  motorBurn: 5, // Schaden pro Sekunde und großem Feuer
  motorRepairSeconds: 6,
};
