<script setup lang="ts">
/** The one-line "what is happening / what do I do" pill, and the clock it is on. */
import { computed } from 'vue';
import type { Projection } from '@/generated/Projection';
import { secondsLeft, statusText } from '@/lib/status';

const props = defineProps<{ view: Projection; deadline: number; now: number; canTap: boolean }>();
const emit = defineEmits<{ tap: [] }>();

/** From here on the countdown is coloured: about to be played for. */
const URGENT_SECONDS = 10;

const text = computed(() => statusText(props.view));
const seconds = computed(() => secondsLeft(props.deadline, props.now));
</script>

<template>
  <div class="kb-status">
    <span class="kb-chip kb-chip--dark">{{ text }}</span>
    <span
      v-if="seconds !== null"
      :class="['kb-chip', { 'kb-chip--urgent': seconds <= URGENT_SECONDS }]"
      role="timer"
      :aria-label="`${seconds} seconds left`"
      >{{ seconds }}s</span
    >
    <button v-if="canTap" type="button" class="kb-btn kb-btn--kaboo" @click="emit('tap')">Tap the pile</button>
  </div>
</template>
