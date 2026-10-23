import { defineComponent, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { EditIcon } from 'tdesign-icons-vue-next'
import { useListKeepAlive } from '../../utils/list-keep-alive'
import { fetchStockPage, stockRequestStats } from '../../api/stock'
import type { StockItem } from '../../api/stock'

/**
 * 库存列表（二级路由 · TSX）
 *
 * 被布局内的嵌套 PageCache 长期缓存（cacheKey = route.path = /stock/list），
 * 三级页面（详情/编辑）返回时保持滚动位置与数据。
 */
export default defineComponent({
  name: 'StockList',
  setup() {
    const router = useRouter()

    const scrollRef = ref<HTMLElement | null>(null)
    const stockList = ref<StockItem[]>([])
    const total = ref(0)
    const pageNum = ref(1)
    const isLoading = ref(false)
    const currentScrollTop = ref(0)
    /** 搜索关键词：材料名称/库存编号模糊过滤（后端分页过滤） */
    const keyword = ref('')
    const isRefreshing = ref(false)
    let searchTimer: ReturnType<typeof setTimeout> | undefined

    /** 重置分页并重新请求（首次进入、搜索、下拉刷新、编辑保存后软刷新触发） */
    const fetchList = async () => {
      isLoading.value = true
      try {
        const { list, total: sum } = await fetchStockPage(1, 15, keyword.value)
        pageNum.value = 1
        stockList.value = list
        total.value = sum
      } finally {
        isLoading.value = false
      }
    }

    const loadMore = async () => {
      if (isLoading.value || stockList.value.length >= total.value) {
        return
      }
      isLoading.value = true
      try {
        const { list } = await fetchStockPage(pageNum.value + 1, 15, keyword.value)
        pageNum.value += 1
        stockList.value = stockList.value.concat(list)
      } finally {
        isLoading.value = false
      }
    }

    const handleScroll = () => {
      currentScrollTop.value = Math.round(scrollRef.value?.scrollTop ?? 0)
      maybeLoadMore()
    }

    /** 触底自动加载：距底部不足 60px 时追加下一页（替代手动"加载更多"按钮） */
    const maybeLoadMore = () => {
      const el = scrollRef.value
      if (
        !el ||
        // 离屏防护：PageCache 移入离屏容器瞬间 scrollTop/scrollHeight 全部归零并
        // 异步派发 scroll 事件，此时 0+0 >= 0-60 恒成立，会误触触底加载
        !el.isConnected ||
        isLoading.value ||
        stockList.value.length >= total.value
      ) {
        return
      }
      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) {
        void loadMore()
      }
    }

    /** 搜索输入：防抖 300ms 后重查第一页（清空触发 change('') 同样走这里恢复全量） */
    const handleKeywordChange = (value: string) => {
      keyword.value = value as string
      if (searchTimer) {
        clearTimeout(searchTimer)
      }
      searchTimer = setTimeout(() => {
        void fetchList()
      }, 300)
    }

    /** 下拉刷新：按当前关键词重拉第一页，完成后收起刷新头 */
    const handlePullRefresh = async () => {
      try {
        await fetchList()
      } finally {
        isRefreshing.value = false
      }
    }

    useListKeepAlive({
      listKey: 'stock-list',
      getScrollEl: () => scrollRef.value,
      onRefresh: async () => {
        await fetchList()
        currentScrollTop.value = 0
      }
    })

    onMounted(fetchList)

    const goDetail = (id: number) => {
      router.push(`/stock/list/detail/${id}`)
    }

    const goEdit = (id: number) => {
      router.push(`/stock/list/edit/${id}`)
    }

    return () => (
      <div class="stock-page">
        <t-search
          v-model={keyword.value}
          class="stock-search"
          placeholder="搜索材料名称 / 库存编号"
          onChange={handleKeywordChange}
        />

        <div class="stock-stats">
          <span>列表请求：{stockRequestStats.listCount} 次</span>
          <span>当前滚动：{currentScrollTop.value} px</span>
          <span>
            已加载：{stockList.value.length} / {total.value} 条
          </span>
        </div>

        {/* v-model 受控 loading：数据返回后置 false 立即收起；
            组件无 loading prop，误传会变成透传 attr，只能靠 3s 超时兜底收起 */}
        <t-pull-down-refresh v-model={isRefreshing.value} class="stock-pull" onRefresh={handlePullRefresh}>
          <div ref={scrollRef} class="stock-scroll" onScroll={handleScroll}>
            {stockList.value.map((item) => (
              <div class="stock-card" key={item.id} onClick={() => goDetail(item.id)}>
                <div class="stock-card-row">
                  <div class="stock-card-code">{item.stockCode}</div>
                  <div class="stock-card-warehouse">{item.warehouse}</div>
                </div>
                <div class="stock-card-row">
                  <div class="stock-card-name">{item.materialName}</div>
                  <div class="stock-card-num">
                    {item.num} {item.unit}
                  </div>
                </div>
                <div class="stock-card-row">
                  <div class="stock-card-date">{item.updateDate}</div>
                  <div
                    class="stock-card-btn"
                    onClick={(event) => {
                      event.stopPropagation()
                      goEdit(item.id)
                    }}
                  >
                    <EditIcon />
                    <span>编辑</span>
                  </div>
                </div>
              </div>
            ))}

            {isLoading.value ? (
              <div class="stock-tip">加载中...</div>
            ) : stockList.value.length >= total.value ? (
              <div class="stock-tip">没有更多了</div>
            ) : null}
          </div>
        </t-pull-down-refresh>
      </div>
    )
  }
})
