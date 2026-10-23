<template>
  <div class="order-page">
    <div class="order-header">
      <div class="order-header-icon" @click="goBack">
        <ChevronLeftIcon></ChevronLeftIcon>
      </div>
      <div class="order-header-title">新增订单</div>
      <div class="order-header-space"></div>
    </div>

    <div class="order-body">
      <div class="order-field">
        <div class="order-field-label">材料名称</div>
        <div class="order-field-input-row">
          <input
            v-model="formData.materialText"
            class="order-field-input"
            placeholder="输入材料，或点右侧选择"
          />
          <span class="order-field-action" @click="goSelect('material')">选择</span>
        </div>
      </div>

      <div class="order-field" @click="goSelect('supplier')">
        <div class="order-field-label">供应商</div>
        <div class="order-field-select">
          <span :class="formData.supplier ? 'order-field-value-active' : 'order-field-value'">
            {{ formData.supplier ? formData.supplier.name : '去选择' }}
          </span>
          <ChevronRightIcon></ChevronRightIcon>
        </div>
      </div>

      <div class="order-field" @click="goSelect('staff')">
        <div class="order-field-label">领料工号</div>
        <div class="order-field-select">
          <span :class="formData.staff ? 'order-field-value-active' : 'order-field-value'">
            {{ formData.staff ? `${formData.staff.name}（${formData.staff.code}）` : '去选择' }}
          </span>
          <ChevronRightIcon></ChevronRightIcon>
        </div>
      </div>

      <div class="order-field">
        <div class="order-field-label">数量（吨）</div>
        <input v-model="formData.num" class="order-field-input" type="digit" placeholder="请输入数量" />
      </div>

      <div class="order-tip">
        从选择页返回本页：表单已填内容不丢失；
        头部返回取消新增：列表不刷新、保持原位置；
        保存返回：列表跳过缓存全新渲染（PageCache 硬刷新）
      </div>

      <t-button block theme="primary" :loading="isSaving" @click="handleSave">
        <template #icon><SaveIcon /></template>
        保存并返回
      </t-button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onActivated, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ChevronLeftIcon, ChevronRightIcon, SaveIcon } from 'tdesign-icons-vue-next'
import { backToList } from '../../utils/list-keep-alive'
import {
  clearPendingSelection,
  ORDER_ADD_FORM_SNAPSHOT_KEY,
  setPendingSelection,
  takePendingSelection
} from '../../utils/selection-holder'
import { createOrder } from '../../api/order'
import type { OptionItem } from '../../api/order'

defineOptions({ name: 'OrderAdd' })

const router = useRouter()

const isSaving = ref(false)

const formData = reactive({
  /** 材料名称：支持手动输入；从选择页选择后回填为选项名 */
  materialText: '',
  supplier: null as OptionItem | null,
  staff: null as OptionItem | null,
  num: ''
})

interface AddFormSnapshot {
  materialText: string
  supplier: OptionItem | null
  staff: OptionItem | null
  num: string
}

/**
 * 消费选择页暂存的数据（缓存激活 / 重新挂载两种到达方式都覆盖）：
 * 先恢复"跳去选择页前"的表单快照（本页未缓存，返回即重新挂载、实例重建，
 * 不恢复快照则多轮选择时先前字段依次丢失），再叠加本轮选择页写入的新值
 */
const consumeSelections = () => {
  const snapshot = takePendingSelection<AddFormSnapshot>(ORDER_ADD_FORM_SNAPSHOT_KEY)
  if (snapshot) {
    formData.materialText = snapshot.materialText
    formData.supplier = snapshot.supplier
    formData.staff = snapshot.staff
    formData.num = snapshot.num
  }
  const material = takePendingSelection<OptionItem>('material')
  if (material) {
    formData.materialText = material.name
  }
  const supplier = takePendingSelection<OptionItem>('supplier')
  if (supplier) {
    formData.supplier = supplier
  }
  const staff = takePendingSelection<OptionItem>('staff')
  if (staff) {
    formData.staff = staff
  }
}

/**
 * 本页未加入 PageCache 缓存名单，从选择页返回时会重新挂载：
 * onMounted 消费选择结果；若加入缓存名单则由 onActivated 消费（缓存激活路径）
 */
onMounted(consumeSelections)
onActivated(consumeSelections)

const goSelect = (type: string) => {
  // 跳选择页前快照整个表单：返回重新挂载时由 consumeSelections 恢复
  setPendingSelection(ORDER_ADD_FORM_SNAPSHOT_KEY, { ...formData })
  router.push({ path: `/select/${type}` })
}

const handleSave = async () => {
  const materialName = formData.materialText.trim()
  if (!materialName) {
    return
  }
  isSaving.value = true
  try {
    await createOrder({
      materialName,
      num: Number(formData.num) || 0,
      supplierName: formData.supplier?.name,
      staffCode: formData.staff?.code,
      staffName: formData.staff?.name
    })
    // 新增成功：返回列表并跳过页面缓存（全新渲染、回到顶部）
    backToList(router, { listKey: 'order-list', routePath: '/order-list', refresh: 'hard' })} finally {
    isSaving.value = false
  }
}

/** 取消新增：直接返回，不打刷新标记 -> 列表不刷新、保持进入前位置 */
const goBack = () => {
  router.back()
}
</script>

<style scoped lang="less">
.order-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--td-bg-color-page, #f5f6f7);
}

.order-header {
  display: flex;
  align-items: center;
  height: 44px;
  padding: 0 12px;
  flex-shrink: 0;
  color: #fff;
  background: var(--td-brand-color, #165dff);

  .order-header-icon {
    font-size: 18px;
    width: 32px;
  }

  .order-header-title {
    flex: 1;
    font-size: 16px;
    font-weight: 700;
  }

  .order-header-space {
    width: 32px;
  }
}

.order-body {
  flex: 1;
  overflow-y: auto;
  padding: 12px;
}

.order-field {
  background: #fff;
  border-radius: 8px;
  padding: 10px 12px;
  margin-bottom: 12px;

  .order-field-label {
    font-size: 13px;
    color: var(--td-text-color-secondary, #666);
    margin-bottom: 6px;
  }

  .order-field-input {
    flex: 1;
    min-width: 0;
    height: 30px;
    border: none;
    outline: none;
    font-size: 15px;
    color: var(--td-text-color-primary, #1a1a1a);
  }

  /** 材料字段：输入框 + 选择入口同行（选择后回填为选项名，也可直接手输） */
  .order-field-input-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .order-field-action {
    flex-shrink: 0;
    font-size: 13px;
    color: var(--td-brand-color, #165dff);
    padding: 2px 10px;
    border: 1px solid var(--td-brand-color, #165dff);
    border-radius: 12px;
  }

  .order-field-select {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 24px;
    color: var(--td-text-color-placeholder, #999);
  }

  .order-field-value-active {
    font-size: 15px;
    color: var(--td-text-color-primary, #1a1a1a);
  }

  .order-field-value {
    font-size: 14px;
    color: var(--td-text-color-placeholder, #999);
  }
}

.order-tip {
  font-size: 12px;
  color: var(--td-text-color-placeholder, #999);
  margin-bottom: 16px;
  line-height: 18px;
}
</style>
