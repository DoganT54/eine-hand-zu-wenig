// Alle Zahlen für die Balance an einem Ort. Wasser: 100 = ein Raum ganz voll.
export const RULES = {
  tripSeconds: 480, // 8 Minuten Fahrt bis zum Hafen

  leakFlow: 1.8, // Wasser pro Sekunde und Leck
  repairSeconds: 4,
  maxLeaks: 10,
  pumpFlow: 1.5, // die ganze Pumpe, verteilt auf alle Räume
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

  steerSpeed: 22, // Tiefe pro Sekunde (0 oben, 100 unten)
  steerNoMotor: 0.35,
  mineSpeed: 5, // Entfernung pro Sekunde, Sonar reicht bis 100
  mineHit: 13, // so nah an unserer Tiefe trifft sie
  hunterDist: 62,
  hunterSpeed: 9,
  hunterFollow: 5,
  hunterShots: 3,
  shotEvery: 9,
  shotSpeed: 15,
  shotHit: 11,
  torpedoSpeed: 34,
  torpedoTurn: 9,
  torpedoSight: 30, // so weit daneben sucht unser Torpedo noch sein Ziel

  // Mittlere Sekunden zwischen zwei Unglücken bei Schwierigkeit 1
  everyLeak: 22,
  everyFire: 42,
  everyEnemy: 30,
  crewFactor: [0.6, 0.6, 0.92, 1.35, 1.75], // nach Zahl der Personen an Bord
  startFactor: 0.75, // Schwierigkeit am Anfang ...
  riseFactor: 0.75, // ... und so viel kommt bis zum Hafen dazu
};
