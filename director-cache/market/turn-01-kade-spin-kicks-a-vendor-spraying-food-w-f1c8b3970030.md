# Night market: Kade spin kicks a vendor spraying food wide

- Film: Night market (`market`)
- Branch: Kade spin kicks a vendor spraying food wide
- Cached: 2026-11-17T23:09:09.548Z

Delete this file to have the director write this turn again.

## What happens

Kade's patience snaps and he spin-kicks a noodle vendor who blocks his path, scattering food across the wet street. In the panic, a pale-haired woman bolts from the crowd ahead, and Voss sees it all through the grid.

Story purpose: Kade's violent outburst flushes Iris out of hiding, but it shows Voss how close Kade is to breaking.

## Dialogue

- **Voss:** Subtle. Half the district grid just watched you do that.
- **Kade:** He was hiding someone behind that stall. I felt it.
- **Voss:** Grey hood, running north. That's her. Don't you dare lose her.
- **Kade:** I want her alive long enough to talk.

## Orbis prompts

Change: The man in the trench coat spins and kicks a stout vendor in a white apron, sending bowls of noodles spraying across the wet street.

Hand-back: The man in the long brown leather trench coat presses two fingers to his ear and speaks, stepping over scattered food. The pale-haired woman in the grey hooded raincoat hurries away down the street ahead. Spilled noodles and broken bowls lie across the wet street ahead. Medium shot from directly behind him at eye level.

## Next choices

- investigate: Track grey hood
- investigate: Question the vendor
- manipulate: Kill street lights
- manipulate: Seal market gates
- intervene: Block her path
- intervene: Jam Voss's feed

## Data

```json
{
  "narration": "Kade's patience snaps and he spin-kicks a noodle vendor who blocks his path, scattering food across the wet street. In the panic, a pale-haired woman bolts from the crowd ahead, and Voss sees it all through the grid.",
  "storyPurpose": "Kade's violent outburst flushes Iris out of hiding, but it shows Voss how close Kade is to breaking.",
  "whatNext": "Kade could chase Iris down before she vanishes, or Voss could use the brawl as an excuse to flood the market with units.",
  "together": "Kade is alone in the street; Voss speaks to him through his earpiece, and Iris flees ahead of him.",
  "dialogue": [
    {
      "speaker": "Voss",
      "line": "Subtle. Half the district grid just watched you do that."
    },
    {
      "speaker": "Kade",
      "line": "He was hiding someone behind that stall. I felt it."
    },
    {
      "speaker": "Voss",
      "line": "Grey hood, running north. That's her. Don't you dare lose her."
    },
    {
      "speaker": "Kade",
      "line": "I want her alive long enough to talk."
    }
  ],
  "onScreen": "Kade spin-kicks a vendor, food spraying across the street, and Iris runs away through the scattering crowd ahead of him.",
  "offScreen": "At the precinct, Voss flags the brawl on the grid and quietly places two patrol units on standby at the market edge.",
  "transitionPrompt": "The man in the trench coat spins and kicks a stout vendor in a white apron, sending bowls of noodles spraying across the wet street.",
  "holdPrompt": "The man in the long brown leather trench coat presses two fingers to his ear and speaks, stepping over scattered food. The pale-haired woman in the grey hooded raincoat hurries away down the street ahead. Spilled noodles and broken bowls lie across the wet street ahead. Medium shot from directly behind him at eye level.",
  "scenePrompt": "The rain-slicked night market is in disarray, with spilled noodles and broken bowls across the street and the crowd scattering. Kade stands over the toppled stall while a pale-haired woman in a grey hooded raincoat flees ahead beneath the neon.",
  "weather": "Light rain, drifting steam",
  "lighting": "Night, neon and stall lamps",
  "security": "District grid alerted",
  "threatLevel": 3,
  "objective": "Catch Iris before she disappears in the market",
  "characters": [
    {
      "name": "Kade",
      "look": "a man in a long brown leather trench coat",
      "role": "Replicant hunter on foot in the market",
      "motivation": "Ordered to retire Iris before dawn; she was his partner three years ago and he was told she died, so he wants the truth before he pulls the trigger",
      "trust": 55
    },
    {
      "name": "Iris",
      "look": "a pale-haired woman in a grey hooded raincoat",
      "role": "Fugitive replicant fleeing through the crowd",
      "motivation": "Carries proof of what Voss did to her unit; must reach the off-world transport at the harbor by dawn, and does not know whether Kade will help her or kill her",
      "trust": 15
    },
    {
      "name": "Captain Voss",
      "look": "",
      "role": "Precinct commander, a voice in Kade's earpiece, watching through the security grid",
      "motivation": "Wants Iris silenced tonight before her proof gets out, and will turn on Kade if he hesitates",
      "trust": 45
    }
  ],
  "keyEvent": "Kade assaulted a market vendor in front of the grid, flushing Iris into the open and putting patrol units on standby.",
  "actions": {
    "investigate": [
      {
        "label": "Track grey hood",
        "detail": "Pull grid camera feeds to follow the woman in the grey hood through the crowd."
      },
      {
        "label": "Question the vendor",
        "detail": "Scan the downed vendor's records to learn who he was hiding behind his stall."
      }
    ],
    "manipulate": [
      {
        "label": "Kill street lights",
        "detail": "Cut the neon and stall lamps on the street ahead to slow Iris and hide the chase from Voss."
      },
      {
        "label": "Seal market gates",
        "detail": "Lock the north gates so Iris is trapped in the market with Kade."
      }
    ],
    "intervene": [
      {
        "label": "Block her path",
        "detail": "Send a delivery cart rolling across the street ahead to cut off Iris's escape."
      },
      {
        "label": "Jam Voss's feed",
        "detail": "Cut Voss's grid view of this street so Kade reaches Iris unwatched."
      }
    ]
  },
  "waitFor": "",
  "partnerLook": ""
}
```
