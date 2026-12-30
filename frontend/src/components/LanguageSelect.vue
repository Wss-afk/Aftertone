<script setup lang="ts">
import { PhGlobe, PhCaretDown } from '@phosphor-icons/vue'
import { useI18n } from '../i18n'

const { locale, setLocale, t } = useI18n()
</script>

<template>
  <div class="preference language-selector" :title="t('语言')">
    <PhGlobe aria-hidden="true" />
    <label for="app-language">{{ t('语言') }}</label>
    <span aria-hidden="true">{{ locale === 'zh-CN' ? '简体中文' : 'English' }}</span>
    <PhCaretDown class="preference-caret" aria-hidden="true" />
    <select id="app-language" :value="locale" @change="setLocale(($event.target as HTMLSelectElement).value)">
      <option value="zh-CN" lang="zh-CN">简体中文</option>
      <option value="en" lang="en">English</option>
    </select>
  </div>
</template>
