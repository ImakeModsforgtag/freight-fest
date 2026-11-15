// Environmental storytelling. Clue fragments point to the bunker code (041379) and the
// specimen vault code (2187); the codes themselves are only checked on the server.
export const NOTES = {
  bulletin: {
    title: 'Bulletin Board',
    body: 'A faded flyer, thumbtacked over a dozen others:\n\n"1st ANNUAL FREIGHT FEST!\nSpring 1979 at the Freight house.\nGames, cake, trampoline races!\nBring the kids. Bring the goats. :)"\n\nSomeone has circled the word SPRING in red crayon, over and over.',
  },
  fireplace: {
    title: 'Fireplace',
    body: 'Cold ashes. Half buried in them is a scorched photograph: a man in a lab coat, a little girl holding a gray koala, and a goat on a leash. Everyone is smiling except the goat. The goat is looking straight at the camera.',
  },
  library: {
    title: 'Open Journal',
    body: 'E. Freight, private journal.\n\n"Lily asked again why the shelf by the window hums at night. I told her it is the pipes. She doesn\'t believe me. She pulls out books until she finds the red one, then I have to close it again before she sees the room behind it."',
  },
  history: {
    title: 'Dusty Note',
    body: 'The house was built over the old Freight Rail freight depot in 1951. Dr. Edmund Freight bought it in 1972 and started digging almost immediately. Neighbors complained about drilling at night.\n\nThe heavy door below the boiler wants the date it all began: month, day, year. The night of the very first Freight Fest.\n\nShe always made me write her birthday on the cake in big numbers so the whole party knew.',
  },
  secret_computer: {
    title: 'Strange Old Computer',
    body: '> PROJECT F.E.S.T.  (Field Experiment in Spectral Transference)\n> STATUS: CONTAINMENT FAILURE\n> SUBJECT F-87 : ESCAPED (BACKYARD)\n> SUBJECT G-21 : DORMANT? (BASEMENT SHELF)\n> SUBJECT W-00 : UNKNOWN. IT DOES NOT SHOW ON CAMERA.\n> LAST LOGIN: E.FREIGHT  04-13-79  23:58',
  },
  shed: {
    title: 'Crumpled Note',
    body: '"Fredrick sleeps under the trampoline during the day. He comes out at half past seven, every night, like clockwork. He goes back under at eight in the morning. Don\'t go out there at night. And if you do, keep the flashlight in his eyes. He HATES the light."',
  },
  shed_drawing: {
    title: 'Pinned Drawing',
    body: 'A crayon drawing of the backyard. A tall goat-man stands next to the trampoline. Behind the trees, drawn in heavy black crayon, is a much taller, thinner figure with two white dots for eyes. Written underneath: "THE TALL MAN IS ALWAYS WATCHING US PLAY".',
  },
  playroom: {
    title: 'Note in the Toy Chest',
    body: '"Dear Gary, I\'m sorry I left you in the basement. Daddy says you have to stay on the shelf now. Daddy says you move when nobody is looking. That\'s silly. You\'re my best friend. Love, Lily (age 7)"',
  },
  drawings: {
    title: 'Note on the Table',
    body: 'Sorted by year. 1977, 1978, 1979. The 1979 box is mostly drawings of a party. In every single one, the stuffed koala is in a different place. In the last one, it is drawn sitting on the drawer of the person looking at the picture.',
  },
  gary_tag: {
    title: 'Shelf Tag',
    body: 'A handwritten tag zip-tied to the shelf: "G-21. DO NOT MAKE EYE CONTACT. DO NOT TURN YOUR BACK. Both. Somehow both."',
  },
  control: {
    title: 'Control Room Files',
    body: 'SPECIMEN VAULT ACCESS\nThe vault uses the two specimen numbers. Koala first, then the goat. Do not write the code down anywhere.\n\n(Someone wrote it down anyway, then scribbled it out.)',
  },
  research_fredrick: {
    title: 'Research File: F-87',
    body: 'SUBJECT F-87 ("FREDRICK"). Originally Fredrick Hale, groundskeeper, and the family goat, Bucky. Transference fused both. Strong aversion to direct light. Nocturnal, 19:30 to 08:00. Investigates sudden noises. Will pursue anything that runs. Cannot or will not enter the house. Reason unknown.',
  },
  research_gary: {
    title: 'Research File: G-21',
    body: 'SUBJECT G-21 ("GARY"). Child\'s plush koala, gray, button eyes. Vessel for a fragment of the transference. Moves ONLY when unobserved by every person present. Observation by a single person is sufficient to freeze it. Becomes agitated on the anniversary of the first test. Staff report finding it in places it could not have reached.',
  },
  research_owners: {
    title: 'Family Records',
    body: 'Dr. Edmund Freight (b. 1931). Daughter: Lily Freight (b. April 13, 1972). Wife: deceased 1975. After April 13, 1979, Edmund was never seen leaving the property. Lily was sent to live with relatives. She asked only for one thing to be sent with her: her koala. It was never found.',
  },
  lab_log: {
    title: 'Lab Log',
    body: 'Day 211: Third transference attempt. The goat screamed in a human voice. Hale is not answering the radio.\nDay 212: Something stood behind the trees all night. Taller than the fence. It did not move when I pointed the light at it. It was simply gone when I blinked.',
  },
  experiment: {
    title: 'Experiment Record',
    body: 'Hypothesis: the rift can be closed by reversing the transference at the exact anniversary. Required: all three specimens present. Problem: the third specimen cannot be contained, recorded, or photographed. It only watches. I think it is waiting for the party to start again.',
  },
  tank: {
    title: 'Cracked Containment Tank',
    body: 'The glass is cracked from the INSIDE. Coarse gray-brown fur is stuck in the cracks, and a single curved horn tip is wedged in the drain grate.',
  },
};

// Children's drawings found in the basement boxes. `secret` ones count toward the daily
// challenge and the Crayon Prophecy achievement.
export const DRAWINGS = [
  { id: 'd_house', title: 'Our House', desc: 'The house with every window drawn black, except one. A smiling face looks out of it.', secret: false },
  { id: 'd_gary', title: 'Gary My Best Friend', desc: 'Lily holding Gary. Gary\'s eyes have been colored in so hard the paper tore.', secret: false },
  { id: 'd_fredrick', title: 'Mr. Hale and Bucky', desc: 'A man and a goat holding hands. In the next drawing they are one tall shape with horns.', secret: false },
  { id: 'd_yard', title: 'Trampoline Day', desc: 'Kids jumping on the trampoline. Underneath it, two yellow eyes are drawn in the shadow.', secret: false },
  { id: 'd_watcher', title: 'The Tall Man', desc: 'A tall black figure standing behind the fence. Written beside it: "he never blinks, he never comes in, he just watches".', secret: true },
  { id: 'd_bunker', title: 'Daddy\'s Room Under the Floor', desc: 'Stairs going down below a big hot machine. A door with numbers. Lily wrote "my birthday!!" next to the door.', secret: true },
  { id: 'd_party', title: 'FREIGHT FEST!!', desc: 'A birthday party. A cake that says 7. Balloons. The date is written at the top: April 13.', secret: true },
  { id: 'd_strange', title: 'Untitled', desc: 'A picture of YOU. The person holding this drawing. Gary is standing right behind you.', secret: true },
];

export const NOTE_IDS = Object.keys(NOTES);
