<script setup lang="ts">
import { useI18n, type MessageValue } from '../i18n'
import { computed, nextTick, ref, watch } from 'vue'
import type { Playlist } from '../api/playlists'
import type { Track } from '../api/tracks'

const { t, text } = useI18n()

type Prompt = { kind: 'create' } | { kind: 'rename'; playlist: Playlist } | { kind: 'create-with-track'; track: Track } | { kind: 'delete'; playlist: Playlist }
const props = defineProps<{ prompt?: Prompt; busy: boolean; error: MessageValue }>()
const emit = defineEmits<{ cancel: []; name: [name: string]; delete: [] }>()
const dialog = ref<HTMLDialogElement>()
const field = ref<HTMLInputElement>()
const cancelButton = ref<HTMLButtonElement>()
const draft = ref('')
const attempted = ref(false)
const titles = { create: '新建歌单', rename: '修改歌单名称', 'create-with-track': '新建并加入', delete: '删除歌单？' }
const title = computed(() => props.prompt ? titles[props.prompt.kind] : '')
const deleting = computed(() => props.prompt?.kind === 'delete')
const name = computed(() => draft.value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, ''))
const invalidName = computed(() => !name.value || Array.from(name.value).length > 80 || /\p{Cc}/u.test(name.value))
const feedback = computed(() => attempted.value && invalidName.value
  ? '请输入 1–80 个字符的歌单名称，名称不能包含控制字符。' : props.error)

watch(() => props.prompt, async prompt => {
  if (!prompt) { if (dialog.value?.open) dialog.value.close(); return }
  draft.value = prompt.kind === 'rename' ? prompt.playlist.name : ''
  attempted.value = false
  if (!dialog.value?.open) dialog.value?.showModal()
  await nextTick()
  if (prompt.kind === 'delete') { cancelButton.value?.focus(); return }
  field.value?.focus()
  if (field.value instanceof HTMLInputElement) field.value.select()
}, { flush: 'post' })

function cancel() { if (!props.busy) emit('cancel') }
function submit() {
  if (props.busy) return
  if (deleting.value) { emit('delete'); return }
  attempted.value = true
  if (!invalidName.value) emit('name', name.value)
}
</script>

<template>
  <dialog ref="dialog" class="rename-dialog playlist-dialog" aria-labelledby="playlist-dialog-title" :aria-describedby="deleting ? 'playlist-delete-description' : undefined" @cancel.prevent="cancel">
    <form v-if="prompt" @submit.prevent="submit">
      <h2 id="playlist-dialog-title">{{ text(title) }}</h2>
      <p v-if="prompt.kind === 'delete'" id="playlist-delete-description">{{ t('将删除「{name}」及其歌曲关联。歌曲和音频文件仍保留在曲库。', { name: prompt.playlist.name }) }}</p>
      <template v-else>
        <p v-if="prompt.kind === 'create-with-track'">{{ t('把「{title}」加入歌单。', { title: prompt.track.title }) }}</p>
        <label for="playlist-name">{{ t('歌单名称') }}</label>
        <input id="playlist-name" ref="field" v-model="draft" type="text" autocomplete="off" :disabled="busy" :aria-invalid="attempted && invalidName" aria-describedby="playlist-feedback" />
      </template>
      <p id="playlist-feedback" class="rename-error error" :role="feedback ? 'alert' : undefined">{{ text(feedback) }}</p>
      <div class="rename-dialog-actions">
        <button ref="cancelButton" class="rename-cancel" type="button" :disabled="busy" @click="cancel">{{ t('取消') }}</button>
        <button v-if="deleting" class="primary playlist-delete-confirm" type="submit" :disabled="busy">{{ busy ? t('正在删除…') : t('确认删除') }}</button>
        <button v-else class="primary rename-save" type="submit" :disabled="busy">{{ busy ? t('正在保存…') : prompt.kind === 'create-with-track' ? t('新建并加入') : t('保存歌单') }}</button>
      </div>
    </form>
  </dialog>
</template>
