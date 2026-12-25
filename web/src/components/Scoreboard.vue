<script setup lang="ts">
/**
 * Two values per player: what their cards came to THIS round, and how many
 * rounds they have won in this room. The first is only known at the reveal: a
 * live total is never shown, and the projection never carries one.
 */
import type { Projection } from '@/generated/Projection';
import { roundPoints, winsLabel } from '@/lib/scores';

defineProps<{ view: Projection }>();
</script>

<template>
  <section class="kb-panel kb-panel--scores" aria-label="Scoreboard">
    <h2 class="kb-panel__title kb-header">Scores</h2>
    <ol class="kb-scores">
      <li
        v-for="p in view.players"
        :key="p.id"
        :class="['kb-scores__row', { 'kb-scores__row--turn': p.isTurn, 'kb-scores__row--you': p.id === view.youId }]"
      >
        <span class="kb-scores__name">
          {{ p.name }}
          <span v-if="p.id === view.youId" class="kb-chip kb-chip--soft">you</span>
          <span v-if="p.calledKaboo" class="kb-chip kb-chip--dark">kaboo</span>
          <span v-if="view.roundResult?.winnerId === p.id" class="kb-chip">won</span>
        </span>
        <span v-if="roundPoints(view, p.id) !== null" class="kb-scores__round">{{ roundPoints(view, p.id) }} pts</span>
        <span class="kb-scores__wins">{{ winsLabel(p.score) }}</span>
      </li>
    </ol>
    <p class="kb-panel__note">Round {{ view.round }} of {{ view.rounds }} · draw pile {{ view.drawPileCount }}</p>
  </section>
</template>
