import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
  state: () => ({
    isMobileMenuOpen: false,
    isSearchOpen: false,
    searchSeed: '',
    announcementDismissed: false,
    activeSection: 'home',
  }),

  actions: {
    toggleMobileMenu() {
      this.isMobileMenuOpen = !this.isMobileMenuOpen
    },

    closeMobileMenu() {
      this.isMobileMenuOpen = false
    },

    openSearch(query = '') {
      this.searchSeed = query
      this.isSearchOpen = true
    },

    closeSearch() {
      this.isSearchOpen = false
      this.searchSeed = ''
    },

    dismissAnnouncement() {
      this.announcementDismissed = true
    },

    setActiveSection(section: string) {
      this.activeSection = section
    },
  },
})
