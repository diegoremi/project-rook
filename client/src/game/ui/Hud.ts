/**
 * Heads-up display.
 *
 * The HUD is intentionally simple: a name plate, an HP bar, a message
 * line and the most-recently-picked-up item. Everything is rendered
 * with `setScrollFactor(0)` so it stays glued to the camera, and
 * `setDepth(10000)` so it always sits on top of the world.
 *
 * The HUD listens to the `PlayerEntity` and the `Inventory` via
 * subscriptions; the scene does not have to push values in.
 */

import Phaser from 'phaser';
import { GameConfig } from '../config/GameConfig';
import type { PlayerEntity } from '../entities/SlicePlayer';
import type { Inventory, InventoryEntry } from '../inventory/Inventory';

const HP_BAR_WIDTH = 140;
const HP_BAR_HEIGHT = 10;
const HP_BAR_X = 16;
const HP_BAR_Y = 48;

export class Hud {
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Container;
  private readonly hpFill: Phaser.GameObjects.Rectangle;
  private readonly hpLabel: Phaser.GameObjects.Text;
  private readonly nameText: Phaser.GameObjects.Text;
  private readonly pickupText: Phaser.GameObjects.Text;
  private readonly messageText: Phaser.GameObjects.Text;

  private inventoryUnsubscribe: (() => void) | null = null;
  private currentHealth = 0;
  private maxHealth = 0;
  private pickupTimer: Phaser.Time.TimerEvent | null = null;
  private messageTimer: Phaser.Time.TimerEvent | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;

    this.layer = scene.add.container(0, 0);
    this.layer.setScrollFactor(0);
    this.layer.setDepth(10000);

    // Background panel for the HUD
    const panel = scene.add.rectangle(8, 8, 240, 96, 0x0d1117, 0.85);
    panel.setOrigin(0, 0);
    panel.setStrokeStyle(1, 0x30363d, 1);
    this.layer.add(panel);

    this.nameText = scene.add.text(16, 16, '', {
      fontFamily: 'monospace',
      fontSize: '12px',
      color: '#ffd166',
      resolution: 2,
    });
    this.nameText.setOrigin(0, 0);
    this.layer.add(this.nameText);

    // HP bar
    const hpTrack = scene.add.rectangle(HP_BAR_X, HP_BAR_Y, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x161b22, 1);
    hpTrack.setOrigin(0, 0);
    hpTrack.setStrokeStyle(1, 0x30363d, 1);
    this.layer.add(hpTrack);

    this.hpFill = scene.add.rectangle(HP_BAR_X, HP_BAR_Y, HP_BAR_WIDTH, HP_BAR_HEIGHT, 0x2ea043, 1);
    this.hpFill.setOrigin(0, 0);
    this.layer.add(this.hpFill);

    this.hpLabel = scene.add.text(HP_BAR_X, HP_BAR_Y + HP_BAR_HEIGHT + 2, 'HP 0/0', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#c9d1d9',
      resolution: 2,
    });
    this.hpLabel.setOrigin(0, 0);
    this.layer.add(this.hpLabel);

    this.pickupText = scene.add.text(16, 78, '', {
      fontFamily: 'monospace',
      fontSize: '9px',
      color: '#ffd166',
      resolution: 2,
    });
    this.pickupText.setOrigin(0, 0);
    this.layer.add(this.pickupText);

    this.messageText = scene.add.text(0, 0, '', {
      fontFamily: 'monospace',
      fontSize: '11px',
      color: '#ffffff',
      backgroundColor: 'rgba(0,0,0,0.6)',
      padding: { x: 8, y: 4 },
      resolution: 2,
    });
    this.messageText.setOrigin(0.5, 1);
    this.messageText.setScrollFactor(0);
    this.messageText.setDepth(10000);
    this.messageText.setVisible(false);
  }

  public bindPlayer(player: PlayerEntity): void {
    this.nameText.setText(player.displayNameText);
    this.maxHealth = player.maxHealthValue;
    this.currentHealth = player.healthValue;
    this.drawHp();
  }

  public setHealth(health: number, maxHealth: number): void {
    this.currentHealth = health;
    this.maxHealth = maxHealth;
    this.drawHp();
  }

  public bindInventory(inventory: Inventory): void {
    this.inventoryUnsubscribe?.();
    this.inventoryUnsubscribe = inventory.subscribe((entries) => this.onInventoryChanged(entries));
  }

  public showMessage(text: string, durationMs = 1500): void {
    const { width, height } = this.scene.scale;
    this.messageText.setText(text);
    this.messageText.setPosition(width / 2, height - 24);
    this.messageText.setVisible(true);

    this.messageTimer?.remove();
    this.messageTimer = this.scene.time.addEvent({
      delay: durationMs,
      callback: () => this.messageText.setVisible(false),
    });
  }

  public destroy(): void {
    this.inventoryUnsubscribe?.();
    this.inventoryUnsubscribe = null;
    this.pickupTimer?.remove();
    this.messageTimer?.remove();
    this.layer.destroy();
    this.messageText.destroy();
  }

  private onInventoryChanged(entries: ReadonlyArray<InventoryEntry>): void {
    if (entries.length === 0) {
      this.pickupText.setText('Inventory: empty');
      return;
    }
    const summary = entries
      .map((entry) => `${entry.itemName} ×${entry.quantity}`)
      .join('  ');
    this.pickupText.setText(summary);
  }

  private drawHp(): void {
    const ratio = this.maxHealth > 0 ? this.currentHealth / this.maxHealth : 0;
    this.hpFill.width = HP_BAR_WIDTH * Math.max(0, Math.min(1, ratio));
    this.hpFill.fillColor = ratio > 0.5
      ? 0x2ea043
      : ratio > 0.25
        ? 0xd29922
        : 0xf85149;
    this.hpLabel.setText(`HP ${this.currentHealth}/${this.maxHealth}`);
  }
}

// Re-export for tests that need to assert against the configured cap.
export const _INVENTORY_CAPACITY_FOR_TESTS = GameConfig.inventoryCapacity;
