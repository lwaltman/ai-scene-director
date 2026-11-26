# Night market: Block her path

- Film: Night market (`market`)
- Branch: Kade spin kicks a vendor spraying food wide → Block her path
- Cached: 2026-11-17T23:10:41.683Z

Delete this file to have the director write this turn again.

## What happens

A delivery cart rolls across the street and pins Iris against a stall, and Kade reaches her before she can climb over. For the first time in three years they stand face to face, and Voss hears every breath.

Story purpose: Kade finally corners Iris and learns she remembers him, while Voss demands he finish it.

## Dialogue

- **Iris:** Kade. They told me you'd be the one they sent.
- **Kade:** They told me you died. Who lied, Iris?
- **Iris:** Ask Voss what he did to our unit.
- **Voss:** Don't let her talk. Do it now, Kade.

## Orbis prompts

Change: Medium close-up of the man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat standing face to face, close together, as they talk.

Hand-back: The man in the long brown leather trench coat and the pale-haired woman in a grey hooded raincoat stand face to face, close together, talking. Light rain and drifting steam glow in the neon around them. Medium close-up of the two of them at eye level.

## Next choices

- investigate: Scan her pockets
- investigate: Trace Voss's orders
- manipulate: Cut the stall lights
- manipulate: Jam the earpiece
- intervene: Delay the patrols
- intervene: Open a back door

## Data

```json
{
  "narration": "A delivery cart rolls across the street and pins Iris against a stall, and Kade reaches her before she can climb over. For the first time in three years they stand face to face, and Voss hears every breath.",
  "storyPurpose": "Kade finally corners Iris and learns she remembers him, while Voss demands he finish it.",
  "whatNext": "Kade could listen to what Iris carries, or obey Voss and end it before she speaks.",
  "together": "Kade and Iris stand face to face beside the stalled cart, his hand on her arm.",
  "dialogue": [
    {
      "speaker": "Iris",
      "line": "Kade. They told me you'd be the one they sent."
    },
    {
      "speaker": "Kade",
      "line": "They told me you died. Who lied, Iris?"
    },
    {
      "speaker": "Iris",
      "line": "Ask Voss what he did to our unit."
    },
    {
      "speaker": "Voss",
      "line": "Don't let her talk. Do it now, Kade."
    }
  ],
  "onScreen": "Kade and Iris stand face to face in the rain, his hand gripping her arm.",
  "offScreen": "Behind them, the runaway delivery cart blocks the street, and patrol units on standby begin moving toward the market.",
  "transitionPrompt": "Medium close-up of the man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat standing face to face, close together, as they talk.",
  "holdPrompt": "The man in the long brown leather trench coat and the pale-haired woman in a grey hooded raincoat stand face to face, close together, talking. Light rain and drifting steam glow in the neon around them. Medium close-up of the two of them at eye level.",
  "scenePrompt": "Under a dripping neon awning, Kade holds Iris by the arm, a stalled delivery cart jammed across the street behind them. Rain and steam drift through the stall lamps.",
  "weather": "Light rain, drifting steam",
  "lighting": "Night, neon and stall lamps",
  "security": "Patrol units mobilizing",
  "threatLevel": 3,
  "objective": "Learn the truth from Iris before Voss forces his hand",
  "characters": [
    {
      "name": "Kade",
      "look": "a man in a long brown leather trench coat",
      "role": "Replicant hunter who has cornered his former partner",
      "motivation": "Ordered to retire Iris before dawn, but now wants to know why Voss told him she was dead",
      "trust": 58
    },
    {
      "name": "Iris",
      "look": "a pale-haired woman in a grey hooded raincoat",
      "role": "Fugitive replicant caught by Kade",
      "motivation": "Carries proof of what Voss did to her unit; must reach the harbor transport by dawn and convince Kade not to kill her",
      "trust": 12
    },
    {
      "name": "Captain Voss",
      "look": "",
      "role": "Precinct commander, a voice in Kade's earpiece, watching through the security grid",
      "motivation": "Wants Iris silenced before she can tell Kade the truth, and will turn on Kade if he hesitates",
      "trust": 45
    }
  ],
  "keyEvent": "Kade has caught Iris face to face, and she named Voss as responsible for what happened to their unit.",
  "actions": {
    "investigate": [
      {
        "label": "Scan her pockets",
        "detail": "Run a grid scan on Iris to reveal what proof she carries."
      },
      {
        "label": "Trace Voss's orders",
        "detail": "Pull the precinct logs from three years ago to see who signed off on Iris's unit."
      }
    ],
    "manipulate": [
      {
        "label": "Cut the stall lights",
        "detail": "Black out the stall lamps and neon around the pair to hide them from the grid cameras."
      },
      {
        "label": "Jam the earpiece",
        "detail": "Flood Kade's earpiece channel with static so Voss cannot hear them."
      }
    ],
    "intervene": [
      {
        "label": "Delay the patrols",
        "detail": "Reroute the approaching patrol units to a false alarm across the district."
      },
      {
        "label": "Open a back door",
        "detail": "Unlock a service door behind the stall so Kade and Iris can slip out of the street."
      }
    ]
  },
  "waitFor": "both a man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat, together in the same frame",
  "partnerLook": "pale-haired woman in a grey hooded raincoat"
}
```
