<script setup lang="ts">
import { PhCheckCircle } from '@phosphor-icons/vue'
import { useI18n } from '../i18n'
import { THEMES, useTheme } from '../composables/useTheme'
import rain from '../assets/rain.webp'
import forest from '../assets/forest.webp'

const { t } = useI18n()
const { theme, setTheme } = useTheme()
</script>

<template>
  <fieldset id="app-theme" class="theme-selector">
    <legend>{{ t('外观主题') }}</legend>
    <div class="theme-options">
      <label v-for="option in THEMES" :key="option.id">
        <input class="visually-hidden" type="radio" name="theme" :value="option.id" :checked="theme === option.id" @change="setTheme(option.id)" />
        <img :src="option.id === 'forest' ? forest : rain" alt="" />
        <PhCheckCircle v-if="theme === option.id" weight="fill" aria-hidden="true" />
        <span>{{ t(option.label) }}</span>
      </label>
    </div>
  </fieldset>
</template>
