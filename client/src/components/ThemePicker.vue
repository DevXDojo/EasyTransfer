<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { supportedThemes } from '@/const'

const theme = defineModel<string>({ required: true })
const { t } = useI18n()
</script>

<template>
  <fieldset id="theme">
    <legend>{{ t('settings.theme') }}</legend>
    <div class="choices">
      <label v-for="{ code } in supportedThemes" :key="code">
        <input type="radio" v-model="theme" name="theme" :value="code" />
        <span class="example" :class="code" aria-hidden="true">
          <svg
            v-for="mode in code === 'auto' ? ['light', 'dark'] : [code]"
            :key="mode"
            :class="mode"
            viewBox="0 0 152 80"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
          >
            <path fill="var(--sky)" d="M0 0h152v80H0z" />
            <path fill="var(--blue)" d="M0 0h152v12H0z" />
            <path
              d="M10 5h12m-12 3h9"
              stroke="white"
              stroke-width="1.5"
              stroke-linecap="round"
            />
            <circle cx="133" cy="6" r="1.75" fill="white" />
            <circle cx="141" cy="6" r="1.75" fill="white" />
            <rect
              x="12"
              y="22"
              width="128"
              height="48"
              rx="5"
              fill="var(--paper)"
              stroke="var(--rule)"
            />
            <path d="M17 22h31v48H17q-5 0-5-5V27q0-5 5-5" fill="var(--aside)" />
            <path
              stroke="var(--rule)"
              d="M94 28v36M54 38h33m14 0h33M54 55h33m14 0h33"
            />
            <rect
              x="19"
              y="42"
              width="22"
              height="7"
              rx="2"
              fill="var(--blue)"
            />
            <rect
              x="19"
              y="52"
              width="22"
              height="11"
              rx="2"
              fill="var(--paper)"
            />
            <path
              d="M20 30h14"
              stroke="var(--blue)"
              stroke-width="4"
              stroke-linecap="round"
            />
            <path
              d="M55 32h12m35 0h12"
              stroke="var(--title)"
              stroke-width="3"
              stroke-linecap="round"
            />
            <path
              d="M55 44h24m23 0h23M55 61h30m17 0h20"
              stroke="var(--inkline)"
              stroke-width="2.4"
              stroke-linecap="round"
            />
            <path
              d="M55 49h17"
              stroke="var(--blue)"
              stroke-width="2.4"
              stroke-linecap="round"
            />
            <path
              d="M102 49h20"
              stroke="#17ab8c"
              stroke-width="2.4"
              stroke-linecap="round"
            />
          </svg>
        </span>
        <span class="caption">{{ t('theme.' + code) }}</span>
      </label>
    </div>
  </fieldset>
</template>
<style scoped>
fieldset,
legend {
  border: 0;
  padding: 0;
  margin: 0;
  min-width: 0;
}
legend {
  font-weight: 600;
  font-size: 1rem;
  margin-bottom: 0.875rem;
}
.choices {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
}
label {
  cursor: pointer;
  display: grid;
  align-content: start;
  gap: 0.625rem;
  position: relative;
  text-align: center;
  font-size: 0.875rem;
  line-height: 1.4;
}
input {
  position: absolute;
  z-index: 1;
  opacity: 0;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  cursor: pointer;
}
.example {
  display: block;
  position: relative;
  aspect-ratio: 1.9;
  border-radius: 0.625rem;
  overflow: hidden;
  box-shadow: 0 0 0 1px var(--line);
}
.example svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  --blue: #247af0;
  --sky: #e7f0ff;
  --aside: #f1f6ff;
  --paper: #fff;
  --title: #485f7e;
  --rule: #d5e0f3;
  --inkline: #adbbd0;
}
.example .dark {
  --blue: #285ca9;
  --sky: #0f1c32;
  --aside: #203554;
  --paper: #1b2b45;
  --title: #c1d4ef;
  --rule: #354862;
  --inkline: #6b81a3;
}
.auto .dark {
  clip-path: polygon(64% 0%, 100% 0, 100% 100%, 36% 100%);
}
label:hover .example {
  box-shadow: 0 0 0 1px var(--brand);
}
input:checked + .example {
  box-shadow:
    0 0 0 2px var(--surface),
    0 0 0 4px var(--brand);
}
input:focus-visible + .example {
  outline: 2px solid var(--ink);
  outline-offset: 6px;
}
input:checked ~ .caption {
  color: var(--brand);
  font-weight: 600;
}
@media (max-width: 480px) {
  .choices {
    gap: 0.875rem;
  }
  .caption {
    overflow-wrap: anywhere;
  }
  .example {
    border-radius: 0.4rem;
  }
}
</style>
