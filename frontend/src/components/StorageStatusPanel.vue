<script setup lang="ts">
import { useI18n, type MessageValue } from '../i18n'
import { computed } from 'vue'
import type { StorageStatus } from '../api/storage'

const { t, text, locale } = useI18n()

const props = defineProps<{ capacity?: StorageStatus; loading: boolean; error: MessageValue }>()
defineEmits<{ refresh: [] }>()
const volumeLabel = computed(() => {
  const drive = props.capacity?.volumeRoot.match(/^([a-z]):/i)?.[1]
  return drive ? t('{drive} 盘可用', { drive: drive.toUpperCase() }) : t('磁盘可用')
})

function bytes(value: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) { value /= 1024; unit++ }
  return `${new Intl.NumberFormat(locale.value, { maximumFractionDigits: 1 }).format(value)} ${units[unit]}`
}
</script>

<template>
  <section class="storage-panel" :aria-label="t('曲库容量')" :aria-busy="loading">
    <div class="storage-heading">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="12" width="20" height="8" rx="2"/><path d="m2 13 3-8h14l3 8M6 16h2m2 0h2"/></svg>
      <h2>{{ t('存储空间') }}</h2>
      <button class="text-button" :disabled="loading" :aria-label="t('刷新容量')" :title="t('刷新容量')" @click="$emit('refresh')">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 5v6h-6m6 0a8 8 0 1 0-1.6 6"/></svg>
      </button>
    </div>
    <p v-if="error" class="storage-unavailable" role="status">{{ text(error) }}</p>
    <template v-else-if="capacity">
      <meter v-if="capacity.diskTotalBytes > 0" :aria-label="volumeLabel" :aria-valuetext="bytes(capacity.diskUsableBytes)" min="0" :max="capacity.diskTotalBytes" :value="capacity.diskUsableBytes"></meter>
      <div class="storage-metrics">
        <div><span>{{ t('音乐占用') }}</span><strong>{{ bytes(capacity.libraryBytes) }}</strong></div>
        <div><span>{{ volumeLabel }}</span><strong>{{ bytes(capacity.diskUsableBytes) }}</strong></div>
      </div>
      <p v-if="!capacity.uploadAllowed" class="storage-warning" role="alert">{{ t('磁盘空间不足，上传已暂停。释放空间后，点击“刷新”重试。') }}</p>
    </template>
    <p v-else class="storage-unavailable" role="status">{{ t('正在读取磁盘容量…') }}</p>
    <details class="storage-details">
      <summary>{{ t('存储说明') }}</summary>
      <p v-if="capacity" class="storage-policy">{{ t('为系统预留 {size}，空间不足时暂停上传。', { size: bytes(capacity.reserveBytes) }) }}</p>
      <p class="storage-note">{{ t('音乐保存在本机，上传来源文件仍会另占空间。') }}</p>
    </details>
  </section>
</template>
