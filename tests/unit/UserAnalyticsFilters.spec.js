import { nextTick, reactive } from 'vue'
import { shallowMount } from '@vue/test-utils'

const mockStore = reactive({
  state: {
    Tests: {
      Test: {
        testStructure: {
          preTest: [
            {
              title: 'Country',
              selectionField: true,
              selectionFields: ['Brazil', 'Spain'],
            },
            { title: 'Occupation', type: 'text' },
          ],
          userTasks: [{ taskName: 'Task 1' }],
        },
      },
    },
    Answer: { testAnswerDocument: { id: 'answers-1' } },
  },
  getters: {
    test: { answersDocId: 'answers-1' },
    visibleUserAnswers: {
      u1: {
        userDocId: 'u1',
        fullName: 'Ana',
        preTestAnswer: [{ answer: 'Brazil' }, { answer: 'Designer' }],
        tasks: {},
      },
      u2: {
        userDocId: 'u2',
        fullName: 'Luis',
        preTestAnswer: [{ answer: 'Spain' }, { answer: '' }],
        tasks: {},
      },
    },
  },
})

jest.mock('vuex', () => ({ useStore: () => mockStore }))
jest.mock('vue-router', () => ({
  useRoute: () => ({ query: {} }),
  useRouter: () => ({ replace: jest.fn(() => Promise.resolve()) }),
}))
jest.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key) => key }) }))
jest.mock('@/shared/utils/toast', () => ({
  showError: jest.fn(),
  showSuccess: jest.fn(),
}))
jest.mock(
  '@/ux/UserTest/components/dialogs/SessionAnalyticsDialog.vue',
  () => ({ name: 'SessionAnalyticsDialog', render: () => null }),
)
jest.mock(
  '@/ux/UserTest/components/UnmoderatedTestAnalytics/TaskDetailsModal.vue',
  () => ({ name: 'TaskDetailsModal', render: () => null }),
)

const UserAnalytics =
  require('@/ux/UserTest/components/UnmoderatedTestAnalytics/UserAnalytics.vue').default

const mountView = () =>
  shallowMount(UserAnalytics, {
    global: {
      mocks: { $t: (key) => key },
      stubs: { SessionAnalyticsDialog: true, TaskDetailsModal: true },
    },
  })

const resetButton = (wrapper) =>
  wrapper
    .findAll('v-btn')
    .find((btn) => btn.attributes('prepend-icon') === 'mdi-filter-remove')

describe('UserAnalytics reset filters', () => {
  it('keeps Reset disabled when no filter is applied', () => {
    const wrapper = mountView()
    expect(wrapper.vm.hasActiveFilters).toBe(false)
    expect(resetButton(wrapper).attributes('disabled')).toBe('true')
  })

  it('enables Reset only while a filter actually narrows the list', async () => {
    const wrapper = mountView()

    wrapper.vm.onFilterChange(0, ['Brazil'])
    await nextTick()
    expect(wrapper.vm.tableData).toHaveLength(1)
    expect(wrapper.vm.hasActiveFilters).toBe(true)
    expect(resetButton(wrapper).attributes('disabled')).toBe('false')

    wrapper.vm.onFilterChange(0, [])
    await nextTick()
    expect(wrapper.vm.tableData).toHaveLength(2)
    expect(wrapper.vm.hasActiveFilters).toBe(false)
    expect(resetButton(wrapper).attributes('disabled')).toBe('true')

    wrapper.vm.onFilterChange(0, ['__ALL__'])
    await nextTick()
    expect(wrapper.vm.tableData).toHaveLength(2)
    expect(wrapper.vm.hasActiveFilters).toBe(false)

    wrapper.vm.selectedFilters[1] = 'design'
    await nextTick()
    expect(wrapper.vm.tableData).toHaveLength(1)
    expect(wrapper.vm.hasActiveFilters).toBe(true)

    wrapper.vm.selectedFilters[1] = null
    await nextTick()
    expect(wrapper.vm.tableData).toHaveLength(2)
    expect(wrapper.vm.hasActiveFilters).toBe(false)
    expect(resetButton(wrapper).attributes('disabled')).toBe('true')
  })
})

describe('UserAnalytics selection filters', () => {
  it('keeps configured choices selectable when only one has a response', async () => {
    mockStore.getters.visibleUserAnswers = {
      u1: {
        userDocId: 'u1',
        fullName: 'Ana',
        preTestAnswer: [{ answer: 'Brazil' }, { answer: 'Designer' }],
        tasks: {},
      },
    }

    const wrapper = mountView()

    await nextTick()

    expect(wrapper.vm.filterDefinitions[0]).toMatchObject({
      isCategorical: true,
      items: [
        { title: 'analytics.all', value: '__ALL__' },
        { title: 'Brazil', value: 'Brazil' },
        { title: 'Spain', value: 'Spain' },
      ],
    })

    wrapper.vm.onFilterChange(0, ['Spain'])
    await nextTick()
    expect(wrapper.vm.tableData).toHaveLength(0)

    wrapper.unmount()
  })
})

describe('UserAnalytics task answer preview', () => {
  const previews = () => {
    mockStore.state.Tests.Test.testStructure.userTasks = [
      {
        taskName: 'Paragraph with question',
        taskType: 'text-area',
        postQuestion: 'What did you think?',
      },
      {
        taskName: 'Short answer with question',
        taskType: 'post-test',
        postQuestion: 'Price you saw?',
      },
      { taskName: 'Paragraph only', taskType: 'text-area' },
      {
        taskName: 'Empty paragraph with question',
        taskType: 'text-area',
        postQuestion: 'Anything else?',
      },
      {
        taskName: 'Empty short answer',
        taskType: 'post-test',
        postQuestion: 'Your age?',
      },
    ]
    const session = {
      userDocId: 'u1',
      fullName: 'Ana',
      preTestAnswer: [],
      tasks: {
        0: { taskAnswer: 'The checkout was confusing', postAnswer: '' },
        1: { taskAnswer: '', postAnswer: '$12' },
        2: { taskAnswer: 'Easy to find', postAnswer: '' },
        3: { taskAnswer: '', postAnswer: '' },
        4: { taskAnswer: '', postAnswer: '' },
      },
    }
    mockStore.getters.visibleUserAnswers = { u1: session }

    const wrapper = mountView()
    wrapper.vm.dialogItem = session
    return wrapper.vm.taskSummaryRows.map((row) => row.answerPreview)
  }

  it('shows the paragraph answer when the paragraph task has a question', () => {
    expect(previews()[0]).toBe('The checkout was confusing')
  })

  it('keeps showing the short answer and the plain paragraph answer', () => {
    expect(previews().slice(1, 3)).toEqual(['$12', 'Easy to find'])
  })

  it('shows a dash when the paragraph or short answer is empty', () => {
    expect(previews().slice(3)).toEqual(['-', '-'])
  })
})

describe('UserAnalytics completion override flag', () => {
  it('marks a task as changed after an admin override', () => {
    mockStore.state.Tests.Test.testStructure.userTasks = [
      { taskName: 'Task 1' },
    ]
    mockStore.getters.visibleUserAnswers = {
      u1: {
        userDocId: 'u1',
        fullName: 'Ana',
        tasks: {
          0: {
            completed: false,
            attempted: true,
            completedOverridden: true,
            participantCompleted: true,
          },
        },
      },
    }

    const wrapper = mountView()
    expect(wrapper.vm.tableData[0].task_0.completedOverridden).toBe(true)

    wrapper.vm.dialogItem = mockStore.getters.visibleUserAnswers.u1
    expect(wrapper.vm.taskSummaryRows[0].completedOverridden).toBe(true)
    expect(wrapper.vm.taskSummaryRows[0].participantCompleted).toBe(true)
    wrapper.unmount()
  })
})

describe('UserAnalytics long task observations', () => {
  const setupObservations = () => {
    mockStore.state.Tests.Test.testStructure.userTasks = [
      { taskName: 'Empty task' },
      { taskName: 'Short comment task' },
      { taskName: 'Multiline comment task' },
      { taskName: 'Overflowing comment task' },
    ]
    const session = {
      userDocId: 'u1',
      fullName: 'Ana',
      preTestAnswer: [],
      tasks: {
        0: { taskObservations: '   ' },
        1: { taskObservations: 'Clear and easy.' },
        2: { taskObservations: 'First line\nSecond line' },
        3: {
          taskObservations:
            "Couldn't find the expected class activity when filtering by week and had to scroll through every module before noticing the toggle.",
        },
      },
    }
    mockStore.getters.visibleUserAnswers = { u1: session }
    return session
  }

  it('shows expansion only for multiline or overflowing observations and cleans up on ref removal', async () => {
    const session = setupObservations()
    const wrapper = mountView()
    wrapper.vm.dialogItem = session
    await nextTick()

    const rows = wrapper.vm.taskSummaryRows
    expect(rows[0].observationPreview).toBe('-')
    expect(rows[0].hasObservations).toBe(false)
    expect(wrapper.vm.canExpandObservation(rows[0])).toBe(false)

    expect(rows[1].hasObservations).toBe(true)
    expect(wrapper.vm.canExpandObservation(rows[1])).toBe(false)

    expect(wrapper.vm.canExpandObservation(rows[2])).toBe(true)
    expect(wrapper.vm.canExpandObservation(rows[3])).toBe(false)

    wrapper.vm.setObservationRef(3, { scrollHeight: 120, clientHeight: 42 })
    expect(wrapper.vm.canExpandObservation(rows[3])).toBe(true)

    wrapper.vm.setObservationRef(3, null)
    expect(wrapper.vm.canExpandObservation(rows[3])).toBe(false)

    wrapper.vm.setObservationRef(3, { scrollHeight: 120, clientHeight: 42 })
    expect(wrapper.vm.canExpandObservation(rows[3])).toBe(true)

    wrapper.vm.setObservationRef(3, { scrollHeight: 42, clientHeight: 42 })
    expect(wrapper.vm.canExpandObservation(rows[3])).toBe(false)

    wrapper.vm.openObservationDialog(rows[0])
    expect(wrapper.vm.showObservationDialog).toBe(false)

    wrapper.vm.showDialog = true
    await nextTick()
    wrapper.vm.openObservationDialog(rows[3])
    expect(wrapper.vm.showObservationDialog).toBe(true)
    expect(wrapper.vm.selectedObservation).toMatchObject({
      taskNumber: 4,
      taskName: 'Overflowing comment task',
      participantName: 'Ana',
      observationPreview: session.tasks[3].taskObservations,
    })
    expect(wrapper.vm.showSessionAnalyticsDialog).toBe(false)

    // Switching participant closes the modal but preserves snapshot until after-leave
    wrapper.vm.dialogItem = { ...session, userDocId: 'u2', fullName: 'Luis' }
    await nextTick()
    expect(wrapper.vm.showObservationDialog).toBe(false)
    expect(wrapper.vm.selectedObservation.participantName).toBe('Ana')

    wrapper.vm.onObservationDialogAfterLeave()
    expect(wrapper.vm.selectedObservation).toBeNull()

    wrapper.unmount()
  })

  it('tracks overflow changes via ResizeObserver and disconnects on unmount', async () => {
    const originalResizeObserver = global.ResizeObserver
    let callback = null
    const observe = jest.fn()
    const unobserve = jest.fn()
    const disconnect = jest.fn()
    global.ResizeObserver = jest.fn((cb) => {
      callback = cb
      return { observe, unobserve, disconnect }
    })

    try {
      const session = setupObservations()
      const wrapper = mountView()
      wrapper.vm.dialogItem = session
      await nextTick()

      const el = { scrollHeight: 42, clientHeight: 42 }
      wrapper.vm.setObservationRef(3, el)
      expect(observe).toHaveBeenCalledWith(el)
      expect(
        wrapper.vm.canExpandObservation(wrapper.vm.taskSummaryRows[3]),
      ).toBe(false)

      el.scrollHeight = 120
      callback([{ target: el }])
      expect(
        wrapper.vm.canExpandObservation(wrapper.vm.taskSummaryRows[3]),
      ).toBe(true)

      wrapper.unmount()
      expect(disconnect).toHaveBeenCalledTimes(1)
    } finally {
      global.ResizeObserver = originalResizeObserver
    }
  })

  it('opens the observation dialog without triggering row click and restores focus after leave', async () => {
    const session = setupObservations()
    const dataTableStub = {
      name: 'v-data-table',
      props: ['items'],
      emits: ['click:row'],
      template: `
        <div>
          <div
            v-for="item in items"
            :key="item.taskIndex"
            :data-testid="'row-' + item.taskIndex"
            @click="$emit('click:row', $event, { item })"
          >
            <slot name="item.observationPreview" :item="item" />
          </div>
        </div>
      `,
    }

    const wrapper = shallowMount(UserAnalytics, {
      attachTo: document.body,
      global: {
        mocks: { $t: (key) => key },
        stubs: {
          SessionAnalyticsDialog: true,
          TaskDetailsModal: true,
          'v-dialog': {
            props: ['modelValue'],
            emits: ['after-leave'],
            template: '<div v-if="modelValue"><slot /></div>',
          },
          'v-card': { template: '<div><slot /></div>' },
          'v-card-title': { template: '<div><slot /></div>' },
          'v-card-text': { template: '<div><slot /></div>' },
          'v-card-actions': { template: '<div><slot /></div>' },
          'v-container': { template: '<div><slot /></div>' },
          'v-row': { template: '<div><slot /></div>' },
          'v-col': { template: '<div><slot /></div>' },
          'v-data-table': dataTableStub,
        },
      },
    })

    wrapper.vm.dialogItem = session
    wrapper.vm.showDialog = true
    await nextTick()

    const expandButton = wrapper.find('[data-testid="observation-expand-btn"]')
    expect(expandButton.exists()).toBe(true)
    expect(expandButton.attributes('aria-label')).toBe(
      'analytics.testDetails.viewFullComment - T3',
    )

    await expandButton.trigger('click')
    expect(wrapper.vm.showObservationDialog).toBe(true)
    expect(wrapper.vm.showSessionAnalyticsDialog).toBe(false)

    const dialogCard = wrapper.find('[data-testid="observation-dialog"]')
    expect(dialogCard.exists()).toBe(true)
    expect(dialogCard.text()).toContain('T3 · Multiline comment task · Ana')
    expect(dialogCard.text()).toContain('First line\nSecond line')

    wrapper.vm.closeObservationDialog()
    await nextTick()
    wrapper.vm.onObservationDialogAfterLeave()
    expect(wrapper.vm.selectedObservation).toBeNull()
    expect(document.activeElement).toBe(expandButton.element)

    await wrapper.find('[data-testid="row-1"]').trigger('click')
    expect(wrapper.vm.showSessionAnalyticsDialog).toBe(true)

    wrapper.unmount()
  })
})
