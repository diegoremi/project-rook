import Phaser from 'phaser';
import { Exploration } from './scene';

new Phaser.Game({
  type: Phaser.CANVAS,
  parent: 'world',
  scale: { mode: Phaser.Scale.RESIZE, width: '100%', height: '100%' },
  backgroundColor: '#161b19',
  // A slow display must not stretch a 200 ms step across many seconds.
  fps: { smoothStep: false, forceSetTimeOut: true, target: 60 },
  pixelArt: true,
  antialias: false,
  audio: { noAudio: true },
  input: { keyboard: false },
  scene: [Exploration],
  banner: false,
});
