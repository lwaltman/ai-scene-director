// Creates the Phaser game. Called once, from the browser only.

import * as Phaser from "phaser";

import { EscapeScene } from "./escape";
import { RoomScene } from "./scene";

export function createGame(parent: HTMLElement) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: "#02040a",
    scale: { mode: Phaser.Scale.RESIZE, width: parent.clientWidth, height: parent.clientHeight },
    render: { antialias: true, roundPixels: false },
    // The interface is React; let it have right-clicks and text boxes.
    disableContextMenu: false,
    input: { keyboard: { capture: [] } },
    // Sound is synthesised in lib/relic/audio.ts; Phaser's own is not used.
    audio: { noAudio: true },
    scene: [RoomScene, EscapeScene],
  });
  return game;
}

/** The running room, for checks made from outside the game. */
export function activeRoom(game: Phaser.Game) {
  return game.scene.getScene("room") as RoomScene;
}

/** The escape, likewise. */
export function activeEscape(game: Phaser.Game) {
  return game.scene.getScene("escape") as EscapeScene;
}
