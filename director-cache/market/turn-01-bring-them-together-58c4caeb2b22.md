# Night market: Bring them together

- Film: Night market (`market`)
- Branch: Bring them together
- Cached: 2026-11-29T23:31:23.946Z

Delete this file to have the director write this turn again.

## What happens

A stall lamp stutters on and off, drawing Kade straight to the awning where Iris crouches, and they meet face to face for the first time in three years. Voss notices the flicker on the grid and starts asking questions.

Story purpose: Kade finds Iris alive, and Voss realizes someone is steering the market's lights.

## Dialogue

- **Voss:** That lamp just glitched on my grid. Who's touching my systems, Kade?
- **Kade:** Iris. They buried an empty box and called it you.
- **Iris:** Voss buried my whole unit. I have the proof, Kade.
- **Kade:** Then show me. I'm not pulling this trigger blind.

## Orbis prompts

Change: Medium close-up of the man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat standing face to face, close together, as they talk.

Hand-back: The man in the long brown leather trench coat and the pale-haired woman in a grey hooded raincoat stand face to face, close together, talking. A flickering warm stall lamp lights their faces in bursts, with light rain dripping off the awning around them. Medium close-up of the two of them at eye level.

## Next choices

- investigate: Scan her drive
- investigate: Trace Voss's orders
- manipulate: Spoof the cameras
- manipulate: Thicken the steam
- intervene: Cut the earpiece
- intervene: Stall the squad

## Data

```json
{
  "narration": "A stall lamp stutters on and off, drawing Kade straight to the awning where Iris crouches, and they meet face to face for the first time in three years. Voss notices the flicker on the grid and starts asking questions.",
  "storyPurpose": "Kade finds Iris alive, and Voss realizes someone is steering the market's lights.",
  "whatNext": "Iris could run before Kade decides, or Voss could trace the flicker back to whoever is helping them.",
  "together": "Kade and Iris stand face to face beneath a flickering stall awning, his hand on her sleeve.",
  "dialogue": [
    {
      "speaker": "Voss",
      "line": "That lamp just glitched on my grid. Who's touching my systems, Kade?"
    },
    {
      "speaker": "Kade",
      "line": "Iris. They buried an empty box and called it you."
    },
    {
      "speaker": "Iris",
      "line": "Voss buried my whole unit. I have the proof, Kade."
    },
    {
      "speaker": "Kade",
      "line": "Then show me. I'm not pulling this trigger blind."
    }
  ],
  "beat": "talk",
  "enemy": "",
  "damage": 0,
  "onScreen": "Kade and Iris stand face to face under a stall awning, its lamp flickering over them as she grips his sleeve.",
  "offScreen": "At the precinct, Voss orders a trace on the lighting fault in the market grid.",
  "transitionPrompt": "Medium close-up of the man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat standing face to face, close together, as they talk.",
  "holdPrompt": "The man in the long brown leather trench coat and the pale-haired woman in a grey hooded raincoat stand face to face, close together, talking. A flickering warm stall lamp lights their faces in bursts, with light rain dripping off the awning around them. Medium close-up of the two of them at eye level.",
  "scenePrompt": "Under a dripping awning, Kade and Iris face each other close, her hand on his sleeve, a single stall lamp flickering over them amid the steam and neon.",
  "weather": "Light rain, drifting steam",
  "lighting": "Neon, one flickering lamp",
  "security": "Grid active, Voss tracing",
  "threatLevel": 3,
  "objective": "Learn Iris's truth before Voss's squad arrives",
  "characters": [
    {
      "name": "Kade",
      "look": "a man in a long brown leather trench coat",
      "role": "Replicant hunter on foot in the market",
      "motivation": "Ordered to retire Iris before dawn; she was his partner three years ago and he was told she died, so he wants the truth before he pulls the trigger",
      "trust": 65
    },
    {
      "name": "Iris",
      "look": "a pale-haired woman in a grey hooded raincoat",
      "role": "Fugitive replicant, now face to face with Kade",
      "motivation": "Carries proof of what Voss did to her unit; must reach the off-world transport at the harbor by dawn, and does not know whether Kade will help her or kill her",
      "trust": 30
    },
    {
      "name": "Captain Voss",
      "look": "",
      "role": "Precinct commander, a voice in Kade's earpiece, watching through the security grid",
      "motivation": "Wants Iris silenced tonight before her proof gets out, and will turn on Kade if he hesitates",
      "trust": 35
    }
  ],
  "keyEvent": "Kade has found Iris alive, and Voss knows someone tampered with the market lights.",
  "actions": {
    "investigate": [
      {
        "label": "Scan her drive",
        "detail": "Use the grid to read what is stored on the proof Iris carries."
      },
      {
        "label": "Trace Voss's orders",
        "detail": "Dig into precinct records to see who signed the order to retire Iris's unit three years ago."
      }
    ],
    "manipulate": [
      {
        "label": "Spoof the cameras",
        "detail": "Loop the grid cameras on this stall so Voss sees an empty awning."
      },
      {
        "label": "Thicken the steam",
        "detail": "Vent the food stalls' boilers so a wall of steam hides the pair."
      }
    ],
    "intervene": [
      {
        "label": "Cut the earpiece",
        "detail": "Jam Kade's earpiece so Voss cannot hear what Iris tells him."
      },
      {
        "label": "Stall the squad",
        "detail": "Reroute traffic signals to slow the retirement squad's approach to the market."
      }
    ]
  },
  "waitFor": "both a man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat, together in the same frame",
  "partnerLook": "pale-haired woman in a grey hooded raincoat"
}
```
