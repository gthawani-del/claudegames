// One entry per game, newest first. The landing page builds its banner and its poster from it.
// Art: covers/<id>-tall.webp (720x960) and covers/<id>-wide.webp (1600x760, calm on the left).
// focus: optional, which height of the tall art the phone banner keeps (0% = top).
// best: reads the player's best result from what the game itself saves, or returns nothing.
self.GAMES = [
  {
    id: 'delivery-challenge',
    title: 'Delivery Challenge',
    kind: 'Street race',
    about: 'One parcel, four riders, three Mumbai maps. Steal it and reach the door first.',
    alt: 'A delivery rider on an orange scooter with a rival close behind, on a sunny Mumbai street',
  },
  {
    id: 'surf',
    title: 'Surf',
    kind: 'Surfing',
    about: 'One breaking wave, 45 seconds. Carve, pump and fly before it catches you.',
    alt: 'A surfer cutting across the face of a huge green wave, with the sun behind it',
    best: (get) => get('surf.best')?.score,
  },
  {
    id: 'santa-mech',
    title: 'Santa Mech',
    kind: 'Robot brawler',
    about: 'Punch, stomp and blast robots to protect the last Christmas tree.',
    alt: 'Santa as a giant red armoured robot, standing over a snowy city at night',
    focus: '4%',
    best: (get) => get('santamech.best'),
  },
  {
    id: 'raftaar',
    title: 'Raftaar',
    kind: 'Arcade racing',
    about: 'Race through glowing rings into nine worlds, and reach the Moon in time.',
    alt: 'A red sports car in a rainy neon city, heading for a glowing ring that opens onto another world',
    focus: '100%',
    best: (get) => get('raftaar1')?.score,
  },
];
