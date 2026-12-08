import { defineStore } from 'pinia'

export const useUiStore = defineStore('ui', {
  state: () => ({
    isMobileMenuOpen: false,
    isSearchOpen: false,
    isFaqOpen: false,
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

    toggleSearch() {
      this.isSearchOpen = !this.isSearchOpen
    },

    closeSearch() {
      this.isSearchOpen = false
    },

    openFaq() {
      this.isFaqOpen = true
    },

    closeFaq() {
      this.isFaqOpen = false
    },

    dismissAnnouncement() {
      this.announcementDismissed = true
    },

    setActiveSection(section: string) {
      this.activeSection = section
    },
  },
})
