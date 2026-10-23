import { createApp } from 'vue'
import TDesign from 'tdesign-mobile-vue'
import 'tdesign-mobile-vue/es/style/index.css'
import App from './app.vue'
import { router } from './router'
import './styles/global.css'

const app = createApp(App)

app.use(router)
app.use(TDesign)

app.mount('#app')
