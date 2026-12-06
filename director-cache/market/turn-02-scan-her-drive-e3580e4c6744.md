# Night market: Scan her drive

- Film: Night market (`market`)
- Branch: Bring them together → Scan her drive
- Cached: 2026-11-29T23:31:37.718Z

Delete this file to have the director write this turn again.

## What happens

The director pulls the drive's contents through the grid: footage of Voss ordering Iris's unit purged, and a harbor transport manifest. But reading it through the grid lets Voss see it too.

Story purpose: Kade sees proof that Voss ordered the purge of Iris's unit, and Voss learns the proof exists and where it is.

## Dialogue

- **Iris:** That's Voss's voice on the purge order. Twelve of us, Kade.
- **Kade:** He signed it the night he told me you died.
- **Voss:** You just opened that file on my grid. Bring me the drive, Kade.
- **Kade:** You lied to me for three years. Why would I?

## Orbis prompts

Change: Medium close-up of the man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat standing face to face, close together, as they talk.

Hand-back: The man in the long brown leather trench coat and the pale-haired woman in a grey hooded raincoat stand face to face, close together, talking. A flickering stall lamp and pale blue light from the drive glow on their faces in the light rain and drifting steam. Medium close-up of the two of them at eye level.

## Next choices

- investigate: Trace squad route
- investigate: Check craft status
- manipulate: Cut Voss's feed
- manipulate: Flood the steam
- intervene: Broadcast the proof
- intervene: Jam the earpiece

## Data

```json
{
  "narration": "The director pulls the drive's contents through the grid: footage of Voss ordering Iris's unit purged, and a harbor transport manifest. But reading it through the grid lets Voss see it too.",
  "storyPurpose": "Kade sees proof that Voss ordered the purge of Iris's unit, and Voss learns the proof exists and where it is.",
  "whatNext": "Kade could turn on Voss and protect Iris, or Voss could offer him a way out if he hands over the drive.",
  "together": "Kade and Iris stand face to face beneath the flickering stall awning, the glowing drive held between them.",
  "dialogue": [
    {
      "speaker": "Iris",
      "line": "That's Voss's voice on the purge order. Twelve of us, Kade."
    },
    {
      "speaker": "Kade",
      "line": "He signed it the night he told me you died."
    },
    {
      "speaker": "Voss",
      "line": "You just opened that file on my grid. Bring me the drive, Kade."
    },
    {
      "speaker": "Kade",
      "line": "You lied to me for three years. Why would I?"
    }
  ],
  "beat": "talk",
  "enemy": "",
  "damage": 0,
  "onScreen": "Kade and Iris stand close as she holds up a glowing drive between them, its light on both their faces.",
  "offScreen": "At the precinct, Voss copies the scan and sends the drive's location to his inbound squad.",
  "transitionPrompt": "Medium close-up of the man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat standing face to face, close together, as they talk.",
  "holdPrompt": "The man in the long brown leather trench coat and the pale-haired woman in a grey hooded raincoat stand face to face, close together, talking. A flickering stall lamp and pale blue light from the drive glow on their faces in the light rain and drifting steam. Medium close-up of the two of them at eye level.",
  "scenePrompt": "Under the dripping awning, Iris presses a glowing blue drive into Kade's hand, its light mixing with the flickering lamp, rain and steam around them.",
  "weather": "Light rain, drifting steam",
  "lighting": "Flickering lamp, drive glow",
  "security": "Grid active, Voss watching",
  "threatLevel": 4,
  "objective": "Decide whether to protect Iris and the proof from Voss",
  "characters": [
    {
      "name": "Kade",
      "look": "a man in a long brown leather trench coat",
      "role": "Replicant hunter, now holding Iris's proof",
      "motivation": "Has seen Voss's purge order and must choose between his orders and his old partner",
      "trust": 70
    },
    {
      "name": "Iris",
      "look": "a pale-haired woman in a grey hooded raincoat",
      "role": "Fugitive replicant, face to face with Kade",
      "motivation": "Must get the proof and herself to the harbor transport by dawn; beginning to hope Kade will help",
      "trust": 40
    },
    {
      "name": "Captain Voss",
      "look": "",
      "role": "Precinct commander, a voice in Kade's earpiece, watching through the security grid",
      "motivation": "Now knows the proof is real and in Kade's hands; wants both silenced",
      "trust": 25
    }
  ],
  "keyEvent": "The drive holds Voss's recorded purge order for Iris's unit, and Voss saw it when it was scanned through the grid.",
  "actions": {
    "investigate": [
      {
        "label": "Trace squad route",
        "detail": "Use the grid to track which street Voss's squad is approaching from."
      },
      {
        "label": "Check craft status",
        "detail": "Query Kade's parked craft to see if Voss has locked it remotely."
      }
    ],
    "manipulate": [
      {
        "label": "Cut Voss's feed",
        "detail": "Sever the precinct's camera feed into the market so Voss goes blind."
      },
      {
        "label": "Flood the steam",
        "detail": "Open the food stalls' steam vents along the street to hide the pair."
      }
    ],
    "intervene": [
      {
        "label": "Broadcast the proof",
        "detail": "Push the purge order onto every screen in the market for the crowd to see."
      },
      {
        "label": "Jam the earpiece",
        "detail": "Kill the signal to Kade's earpiece so Voss can no longer pressure him."
      }
    ]
  },
  "waitFor": "both a man in the long brown leather trench coat and a pale-haired woman in a grey hooded raincoat, together in the same frame",
  "partnerLook": "pale-haired woman in a grey hooded raincoat"
}
```
