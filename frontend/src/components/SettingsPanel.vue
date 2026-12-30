<script setup lang="ts">
import { ref, watch } from 'vue'
import { lockPageScroll } from '../utils/pageScrollLock'
import { PhCaretRight, PhKeyboard, PhX } from '@phosphor-icons/vue'
import { useI18n, type MessageValue } from '../i18n'
import type { StorageStatus } from '../api/storage'
import LanguageSelect from './LanguageSelect.vue'
import StorageStatusPanel from './StorageStatusPanel.vue'
import ThemeSelect from './ThemeSelect.vue'

const props = defineProps<{
  open: boolean
  overlay: boolean
  capacity?: StorageStatus
  loading: boolean
  error: MessageValue
  shortcutsOpen: boolean
  shortcutsEnabled: boolean
}>()
defineEmits<{ close: []; refresh: []; shortcuts: [] }>()
const { t } = useI18n()
const closeButton = ref<HTMLButtonElement>()
watch([() => props.open, () => props.overlay], ([open, overlay], [wasOpen], onCleanup) => {
  if (!open) return
  if (overlay) onCleanup(lockPageScroll())
  const panel = closeButton.value?.closest('aside')
  if (!wasOpen && panel) panel.scrollTop = 0
  if (!wasOpen || (overlay && !panel?.contains(document.activeElement))) {
    closeButton.value?.focus({ preventScroll: true })
  }
}, { flush: 'post' })
</script>

<template>
  <aside v-show="open" id="settings-panel" class="settings-panel"
    :role="overlay ? 'dialog' : undefined" :aria-modal="overlay || undefined" aria-labelledby="settings-heading">
    <header>
      <h2 id="settings-heading">{{ t('设置') }}</h2>
      <button ref="closeButton" class="settings-close" :aria-label="t('关闭设置')" @click="$emit('close')">
        <PhX aria-hidden="true" />
      </button>
    </header>
    <ThemeSelect />
    <div class="settings-links">
      <LanguageSelect />
      <button class="preference shortcuts-toggle" :aria-label="t('键盘快捷键')" :aria-keyshortcuts="shortcutsEnabled ? '?' : undefined"
        aria-haspopup="dialog" aria-controls="keyboard-shortcuts" :aria-expanded="shortcutsOpen" @click="$emit('shortcuts')">
        <PhKeyboard aria-hidden="true" />{{ t('键盘快捷键') }}<PhCaretRight class="preference-caret" aria-hidden="true" />
      </button>
    </div>
    <StorageStatusPanel :capacity="capacity" :loading="loading" :error="error" @refresh="$emit('refresh')" />
  </aside>
</template>
