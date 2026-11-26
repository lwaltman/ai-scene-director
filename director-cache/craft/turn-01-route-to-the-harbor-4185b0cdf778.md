# Sky run: Route to the harbor

- Film: Sky run (`craft`)
- Branch: Kade spin kicks a vendor spraying food wide → Block her path → Route to the harbor
- Cached: 2026-11-17T23:12:12.316Z

Delete this file to have the director write this turn again.

## What happens

Air control's lights flip green along a straight corridor toward the pyramids, and Kade opens the throttle. The cleared lane is fast, but it lights them up on every tracking board, and Voss scrambles two interceptors onto their tail.

Story purpose: The cleared corridor gives Kade speed but exposes him, and Voss's offer to forget tonight turns into pursuit.

## Dialogue

- **Voss:** A green corridor, Kade? Someone's helping you. That makes it worse.
- **Iris:** Who opened that lane? You said nobody knew our route.
- **Kade:** I don't know. Hold on to the proof and stay down.
- **Voss:** Interceptors are on you. Land now, and this stays between us.

## Orbis prompts

Change: Two sleek black interceptor craft with blue engine glow fly in close behind the dark flying craft between the green-lit towers. The dark angular flying craft with glowing red taillights keeps flying forward at speed, towers streaming past it, staying large in the frame. Medium shot from just behind and beside the craft at its own height, the craft large in the frame.

Hand-back: The dark angular flying craft with glowing red taillights flies forward at speed through the middle of the city, towers and green lights streaming past it, staying large in the frame. Dense city towers with glowing holographic billboards rise close around it on both sides. Two sleek black interceptor craft with blue engine glow follow close behind it. Medium shot from just behind and beside the craft at its own height, the craft large in the frame.

## Next choices

- investigate: Trace the corridor
- investigate: Scan the proof
- manipulate: Summon the storm
- manipulate: Kill billboard lights
- intervene: Cut through gap
- intervene: Jam their guns

## Data

```json
{
  "narration": "Air control's lights flip green along a straight corridor toward the pyramids, and Kade opens the throttle. The cleared lane is fast, but it lights them up on every tracking board, and Voss scrambles two interceptors onto their tail.",
  "storyPurpose": "The cleared corridor gives Kade speed but exposes him, and Voss's offer to forget tonight turns into pursuit.",
  "whatNext": "Kade could hold the straight run and race the interceptors, or break off into the towers where the guns can't line up.",
  "together": "Two interceptors hold close behind the craft.",
  "dialogue": [
    {
      "speaker": "Voss",
      "line": "A green corridor, Kade? Someone's helping you. That makes it worse."
    },
    {
      "speaker": "Iris",
      "line": "Who opened that lane? You said nobody knew our route."
    },
    {
      "speaker": "Kade",
      "line": "I don't know. Hold on to the proof and stay down."
    },
    {
      "speaker": "Voss",
      "line": "Interceptors are on you. Land now, and this stays between us."
    }
  ],
  "onScreen": "Tower lights beside Kade's craft flash green, and two black interceptors with blue engine glow fly in close behind it.",
  "offScreen": "In the precinct tower, Voss orders the corridor logged and sends two interceptors from the harbor patrol after the craft.",
  "transitionPrompt": "Two sleek black interceptor craft with blue engine glow fly in close behind the dark flying craft between the green-lit towers. The dark angular flying craft with glowing red taillights keeps flying forward at speed, towers streaming past it, staying large in the frame. Medium shot from just behind and beside the craft at its own height, the craft large in the frame.",
  "holdPrompt": "The dark angular flying craft with glowing red taillights flies forward at speed through the middle of the city, towers and green lights streaming past it, staying large in the frame. Dense city towers with glowing holographic billboards rise close around it on both sides. Two sleek black interceptor craft with blue engine glow follow close behind it. Medium shot from just behind and beside the craft at its own height, the craft large in the frame.",
  "scenePrompt": "The craft races down a corridor of green-lit towers through the rain, with two black interceptors glowing blue close on its tail. Holographic billboards blaze on the towers on either side.",
  "weather": "Rain, storm building",
  "lighting": "Green corridor lights, holograms",
  "security": "Interceptors in pursuit",
  "threatLevel": 3,
  "objective": "Shake the interceptors and reach the harbor transport",
  "characters": [
    {
      "name": "Kade",
      "look": "",
      "role": "Replicant hunter turned fugitive, flying the craft",
      "motivation": "Committed to the run with Iris, but an unknown helper on the grid unsettles him",
      "trust": 62
    },
    {
      "name": "Iris",
      "look": "",
      "role": "Fugitive replicant aboard the craft, Kade's former partner",
      "motivation": "Carries the proof against Voss; suspects whoever cleared the corridor could be a trap",
      "trust": 18
    },
    {
      "name": "Captain Voss",
      "look": "",
      "role": "Precinct commander, a voice on the radio with interceptors and tower guns at his command",
      "motivation": "Wants the proof destroyed and Iris silenced, and now also wants to know who is helping Kade",
      "trust": 38
    }
  ],
  "keyEvent": "An unknown hand cleared a green corridor toward the pyramids, and Voss sent two interceptors after the craft.",
  "actions": {
    "investigate": [
      {
        "label": "Trace the corridor",
        "detail": "Search the air-control logs to show who Voss thinks opened the green lane."
      },
      {
        "label": "Scan the proof",
        "detail": "Read Iris's data to reveal whose names are on the burn order."
      }
    ],
    "manipulate": [
      {
        "label": "Summon the storm",
        "detail": "Push the building storm into heavy rain and lightning that blinds the interceptors' sensors."
      },
      {
        "label": "Kill billboard lights",
        "detail": "Black out the holographic billboards beside the craft to hide its silhouette."
      }
    ],
    "intervene": [
      {
        "label": "Cut through gap",
        "detail": "Send the craft banking through a narrow gap between two towers to break line of sight."
      },
      {
        "label": "Jam their guns",
        "detail": "Lock the interceptors' weapons systems before they can open fire."
      }
    ]
  },
  "waitFor": "",
  "partnerLook": ""
}
```
