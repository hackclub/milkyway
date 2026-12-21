<script>
  import { slide } from 'svelte/transition';
  import Tooltip from '../Tooltip.svelte';
  import HackatimeSetupPopup from '../HackatimeSetupPopup.svelte';
  import ArtlogPopup from '../ArtlogPopup.svelte';
  import ArtlogListPopup from '../ArtlogListPopup.svelte';
  import { getCreatureShapeFromCreature } from '$lib/data/prompt-data.js';

  let { projInfo = $bindable(), x, y, selected = $bindable(false), onSelect, onMouseDown = null, onShowPromptPopup, onDelete, onOpenRouletteSpin = null, onShipProject, onPaintChipsClaimed = null, user, isRoomEditing = false, readOnly = false, milkywaySubmissionClosed = false} = $props();

  // Show stellar ship only if the project field stellarShipResult indicates true
  let displayHasStellarShip = $derived(
    (projInfo?.stellarShipResult === 1) ||
    (projInfo?.stellarShipResult === '1') ||
    (projInfo?.stellarShipResult === true) ||
    (projInfo?.stellarShipResult === 'true')
  );

  // Debug logging to trace stellar ship flag state
  $effect(() => {
    console.log('stellarShipResult', {
      id: projInfo?.id,
      name: projInfo?.name,
      stellarShipResult: projInfo?.stellarShipResult,
      displayHasStellarShip
    });
  });
  
  // Flying chips animation state
  /** @type {Array<{id: number, x: number, y: number}>} */
  let flyingChips = $state([]);
  
  let isEditing = $state(false);
  let isUpdating = $state(false);
  
  // Store original values for discard functionality
  /** @type {{name?: string, description?: string, shipURL?: string, githubURL?: string, projectImage?: string}} */
  let originalValues = $state({});
  
  // Image upload state
  let projectImage = $state('');
  let isUploadingImage = $state(false);

  // HackaTime projects state
  let hackatimeProjects = $state([]);
  let selectedHackatimeProjects = $state(new Set());
  let isLoadingHackatime = $state(false);
  let currentHackatimeHours = $state(0);
  let hackatimeUserNotFound = $state(false);
  let hasRestoredProjects = $state(false); // Track if we've already restored projects
  let hasAttemptedFetch = $state(false); // Track if we've attempted to fetch projects

  // Delete confirmation state
  let showDeleteConfirm = $state(false);
  let isDeleting = $state(false);

  // HackaTime setup popup state
  let showHackatimeSetup = $state(false);

  // Artlog popup state
  let showArtlogPopup = $state(false);
  let showArtlogListPopup = $state(false);
  let artlogSuccessMessage = $state('');
  let showArtlogSuccess = $state(false);
  
  // YSWS submission data state
  /** @type {{id: string, notesToUser: string, coinsAwarded: number} | null} */
  let yswsSubmissionData = $state(null);
  let isLoadingSubmission = $state(false);
  /** @type {string | null} */
  let submissionError = $state(null);
  /** @type {string | null} */
  let lastFetchedProjectId = $state(null);
  
  // Paint chips claim state (for post-first-ship hours)
  let isClaimingPaintChips = $state(false);
  let paintChipsClaimSuccess = $state(false);
  
  // Bet reward state
  let unrewardedBetCoins = $state(0);
  let isLoadingBetRewards = $state(false);
  
  // Shipping confirmation state - check if project status is "submitted"
  let isProjectShipped = $derived(projInfo.status === 'submitted');

  // Fetch unrewarded bet coins for this project
  async function fetchBetRewards() {
    if (!projInfo.id) return;
    try {
      isLoadingBetRewards = true;
      const response = await fetch(`/api/bet/unrewarded?projectId=${projInfo.id}`);
      const data = await response.json();
      if (data.success) {
        unrewardedBetCoins = data.totalCoins || 0;
      }
    } catch (error) {
      console.error('[ProjectEgg] Error fetching bet rewards:', error);
    } finally {
      isLoadingBetRewards = false;
    }
  }

  // Load bet rewards when project is selected
  $effect(() => {
    if (selected && projInfo.id) {
      fetchBetRewards();
    }
  });
  
  // Calculate total project hours for display / paint chips:
  // total = code hours + approved art hours + pending art hours
  let totalDisplayHours = $derived(() => {
    const codeHours = projInfo.hackatimeHours || 0;
    const approvedArt = projInfo.approvedArtHours || 0;
    const pendingArt = projInfo.pendingArtHours || 0;
    const totalArt = approvedArt + pendingArt;
    return Math.round((codeHours + totalArt) * 100) / 100;
  });
  
  // Extract specific values to avoid unnecessary effect re-runs
  let projectStatus = $derived(projInfo.status);
  let projectId = $derived(projInfo.id);
  
  
  // Check if project is incomplete roulette
  let isIncompleteRoulette = $derived(() => {
    if (!projInfo.addn) {
      // If no addn field but promptinfo is roulette and no description with results, it's incomplete
      if (projInfo.promptinfo?.toLowerCase() === 'roulette' && 
          (!projInfo.description || !projInfo.description.includes('CAMERA:'))) {
        return true;
      }
      return false;
    }
    
    try {
      const addnData = JSON.parse(projInfo.addn);
      return addnData.rouletteStatus === 'spinning';
    } catch {
      return false;
    }
  });
  
  // Get current roulette progress
  let rouletteProgress = $derived(() => {
    if (!projInfo.addn) {
      // Return empty progress if no addn field
      return { camera: '', gameplay: '', setting: '' };
    }
    try {
      const addnData = JSON.parse(projInfo.addn);
      return addnData.spins || { camera: '', gameplay: '', setting: '' };
    } catch {
      return { camera: '', gameplay: '', setting: '' };
    }
  });



  // Function to update project in Airtable
  async function updateProject(projectId, updates) {
    try {
      isUpdating = true;
      const response = await fetch('/api/projects', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId,
          updates
        })
      });

      const result = await response.json();
      
      if (!result.success) {
        console.error('Failed to update project:', result.error);
        // You could add user notification here
        return false;
      }
      return true;
    } catch (error) {
      console.error('Error updating project:', error);
      // You could add user notification here
      return false;
    } finally {
      isUpdating = false;
    }
  }

  // Function to upload project image using Airtable's uploadAttachment API
  async function uploadProjectImage(projectId, imageData) {
    try {
      const response = await fetch('/api/upload-project-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId,
          imageData,
          filename: `project-image-${Date.now()}.jpg`,
          contentType: 'image/jpeg'
        })
      });

      const result = await response.json();
      
      if (!result.success) {
        console.error('Failed to upload project image:', result.error);
        return false;
      }
      
      console.log('Image uploaded successfully:', result.attachment);
      return true;
    } catch (error) {
      console.error('Error uploading project image:', error);
      return false;
    }
  }

  // Start edit mode
  function startEdit() {
    if (milkywaySubmissionClosed) return;
    originalValues = {
      name: projInfo.name,
      description: projInfo.description,
      shipURL: projInfo.shipURL,
      githubURL: projInfo.githubURL,
      projectImage: projInfo.projectImage
    };
    // Initialize project image from existing data (check both projectImage and image fields)
    projectImage = projInfo.projectImage || projInfo.image || '';
    isEditing = true;
    // Fetch HackaTime projects when editing starts
    fetchHackatimeProjects();
  }

  // Calculate total hours from selected HackaTime projects
  function calculateSelectedHackatimeHours() {
    let totalHours = 0;
    selectedHackatimeProjects.forEach(selectedProjectName => {
      const project = hackatimeProjects.find(p => p.name === selectedProjectName);
      if (project) {
        totalHours += project.hours;
      }
    });
    return Math.round(totalHours * 100) / 100; // Round to 2 decimal places
  }

  // Save changes
  async function saveChanges() {
    if (milkywaySubmissionClosed) return;
    if (!projInfo.id) return;
    
    // Convert selected projects to a comma-separated string
    const selectedProjectsString = Array.from(selectedHackatimeProjects).join(', ');
    
    // Use the current hours count (already calculated)
    const calculatedHours = currentHackatimeHours;
    
    /** @type {any} */
    const updates = {
      projectname: projInfo.name,
      description: projInfo.description,
      shipURL: projInfo.shipURL,
      githubURL: projInfo.githubURL,
      hackatimeProjects: selectedProjectsString,
      hackatimeHours: calculatedHours
    };
    
    console.log('Saving project data:', {
      selectedProjects: selectedProjectsString,
      calculatedHours: calculatedHours
    });
    
    // Upload image separately if it has changed
    let imageUploadSuccess = true;
    if (projInfo.projectImage && projInfo.projectImage !== originalValues.projectImage) {
      imageUploadSuccess = await uploadProjectImage(projInfo.id, projInfo.projectImage);
    }
    
    // Update project data (only if image upload succeeded or wasn't needed)
    const projectUpdateSuccess = await updateProject(projInfo.id, updates);
    
    if (projectUpdateSuccess && imageUploadSuccess) {
      // Update the local projInfo object with the saved values
      projInfo.hackatimeProjects = selectedProjectsString;
      projInfo.hackatimeHours = calculatedHours;
      
      isEditing = false;
      originalValues = {};
      // Clear the selected projects after saving
      selectedHackatimeProjects = new Set();
      // Reset the restoration flag so next edit can restore from database
      hasRestoredProjects = false;
    } else if (!imageUploadSuccess) {
      alert('Failed to upload image. Please try again.');
    } else if (!projectUpdateSuccess) {
      alert('Failed to save project changes. Please try again.');
    }
  }

  // Discard changes
  function discardChanges() {
    projInfo.name = originalValues.name || '';
    projInfo.description = originalValues.description || '';
    projInfo.shipURL = originalValues.shipURL || '';
    projInfo.githubURL = originalValues.githubURL || '';
    projInfo.projectImage = originalValues.projectImage || '';
    projectImage = originalValues.projectImage || '';
    isEditing = false;
    originalValues = {};
    // Clear the selected projects when discarding
    selectedHackatimeProjects = new Set();
    // Reset the restoration flag so next edit can restore from database
    hasRestoredProjects = false;
  }

  // Handle image file selection
  function handleImageSelect(event) {
    const file = event.target.files[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/')) {
      alert('Please select an image file');
      return;
    }

    // Validate file size (max 5MB)
    if (file.size > 5 * 1024 * 1024) {
      alert('Image file is too large. Please select an image smaller than 5MB.');
      return;
    }

    isUploadingImage = true;

    // Convert to base64
    const reader = new FileReader();
    reader.onload = function(e) {
      const base64String = e.target?.result;
      if (base64String && typeof base64String === 'string') {
        projectImage = base64String;
        projInfo.projectImage = base64String;
      }
      isUploadingImage = false;
    };
    reader.onerror = function() {
      alert('Error reading image file');
      isUploadingImage = false;
    };
    reader.readAsDataURL(file);
  }

  // Trigger file input click
  function selectImage() {
    const fileInput = document.getElementById('project-image-input');
    if (fileInput) {
      fileInput.click();
    }
  }

  // Add art hours function
  function addArtHours() {
    if (milkywaySubmissionClosed) return;
    showArtlogPopup = true;
  }

  // Handle artlog success
  /**
   * @param {number} hours
   */
  function handleArtlogSuccess(hours) {
    artlogSuccessMessage = `artlog for ${hours} hour${hours !== 1 ? 's' : ''} successfully created!\nyou'll get coins for these artlogs once you ship your project :)`;
    showArtlogSuccess = true;
    
    // Update local pending art hours state for immediate feedback
    projInfo.pendingArtHours = (projInfo.pendingArtHours || 0) + hours;
    
    // Hide the message after 5 seconds
    setTimeout(() => {
      showArtlogSuccess = false;
    }, 5000);
  }

  // Open artlog list
  function viewPastArtlogs() {
    showArtlogListPopup = true;
  }

  // Ship project validation
  let shipProjectValidation = $derived(() => {
    const missing = [];
    
    if (!projInfo.name || projInfo.name === 'untitled game!' || projInfo.name.trim() === '') {
      missing.push('project name');
    }
    
    if (!projInfo.description || projInfo.description.trim() === '') {
      missing.push('game description');
    }
    
    if (!projInfo.shipURL || projInfo.shipURL.trim() === '') {
      missing.push('ship url');
    }
    
    if (!projInfo.githubURL || projInfo.githubURL.trim() === '') {
      missing.push('github url');
    }
    
    // Hours validation is handled separately in hasHoursIssue check below
    
    if (!projInfo.projectImage && !projInfo.image) {
      missing.push('custom image');
    }
    
    // Check user profile requirements
    const hasGitHubUsername = user?.githubUsername && user.githubUsername.trim() !== '';
    
    // Check new required profile fields
    const hasHowDidYouHear = user?.howDidYouHear && user.howDidYouHear.trim() !== '';
    const hasDoingWell = user?.doingWell && user.doingWell.trim() !== '';
    const hasImprove = user?.improve && user.improve.trim() !== '';
    
    if (!hasGitHubUsername || !hasHowDidYouHear || !hasDoingWell || !hasImprove) {
      missing.push('profile information');
    }
    
    // Check Hack Club Auth requirement
    const hasHackclubAuth = user?.hackclub_id && user.hackclub_id.trim() !== '';
    if (!hasHackclubAuth) {
      missing.push('Hack Club verification (go to Profile Settings)');
    }
    
    // Check if this is a roulette project that needs wheel spinning
    if (projInfo.promptinfo === 'roulette') {
      try {
        const addnData = projInfo.addn ? JSON.parse(projInfo.addn) : {};
        const rouletteStatus = addnData.rouletteStatus;
        
        if (rouletteStatus !== 'complete') {
          missing.push('roulette wheels to be spun');
        }
      } catch (error) {
        // If addn data is invalid, treat as incomplete roulette
        missing.push('roulette wheels to be spun');
      }
    }
    
    // Separate hours validation from other requirements
      const hasHoursIssue = (() => {
      // Handle shippedHours - it might be an array/object from Airtable
      // Take the highest value since people can ship multiple times
      let shippedHours = 0;
      if (projInfo.hoursShipped) {
        if (typeof projInfo.hoursShipped === 'number') {
          shippedHours = projInfo.hoursShipped;
        } else if (Array.isArray(projInfo.hoursShipped)) {
          shippedHours = Math.max(...projInfo.hoursShipped) || 0;
        } else if (projInfo.hoursShipped && typeof projInfo.hoursShipped === 'object') {
          // Handle object like {0: 26.9, 1: 30.5} - take the highest value
          const values = Object.values(projInfo.hoursShipped);
          shippedHours = Math.max(...values) || 0;
        }
      }
      
      // For submission, only count code hours + approved art hours
      const currentHours =
        (projInfo.hackatimeHours || 0) + (projInfo.approvedArtHours || 0);
      
      console.log('Frontend hours validation (submission hours):', { 
        shippedHours,
        currentHours,
        hoursShippedRaw: projInfo.hoursShipped || 0,
        hackatimeHours: projInfo.hackatimeHours,
        approvedArtHours: projInfo.approvedArtHours,
        pendingArtHours: projInfo.pendingArtHours,
        projInfo 
      });
      
      if (currentHours < 5) {
        return true; // First time shipping - need at least 5 hours
      } else if (shippedHours > 0 && currentHours < shippedHours + 5) {
        return true; // Re-shipping - need 5 more hours since last shipment
      }
      return false;
    })();

    return {
      canShip: missing.length === 0 && !hasHoursIssue,
      missingFields: missing,
      hasHoursIssue: hasHoursIssue
    };
  });

  function shipProject() {
    if (milkywaySubmissionClosed) return;
    const validation = shipProjectValidation();
    if (validation.canShip && onShipProject) {
      onShipProject(projInfo);
    }
  }


  // Function to format time ago
  function formatTimeAgo(dateString) {
    const now = new Date();
    const shipDate = new Date(dateString);
    const diffMs = now.getTime() - shipDate.getTime();
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    
    if (diffDays > 0) {
      return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    } else if (diffHours > 0) {
      return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    } else {
      return 'just now';
    }
  }


  // Delete project function
  async function deleteProject() {
    if (milkywaySubmissionClosed) return;
    if (!projInfo.id || !onDelete) return;
    
    try {
      isDeleting = true;
      const response = await fetch('/api/projects', {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId: projInfo.id
        })
      });

      const result = await response.json();
      
      if (result.success) {
        // Call the parent's delete handler to remove from list
        onDelete(projInfo.id);
        showDeleteConfirm = false;
      } else {
        console.error('Failed to delete project:', result.error);
        // You could add user notification here
      }
    } catch (error) {
      console.error('Error deleting project:', error);
      // You could add user notification here
    } finally {
      isDeleting = false;
    }
  }

  // Show delete confirmation
  function confirmDelete() {
    if (milkywaySubmissionClosed) return;
    showDeleteConfirm = true;
  }

  // Cancel delete
  function cancelDelete() {
    showDeleteConfirm = false;
  }

  // Open HackaTime setup popup
  function openHackatimeSetup() {
    showHackatimeSetup = true;
  }

  // Close HackaTime setup popup
  function closeHackatimeSetup() {
    showHackatimeSetup = false;
  }

  // Fetch HackaTime projects for this project
  async function fetchHackatimeProjects() {
    if (!projInfo.created) return;
    
    try {
      isLoadingHackatime = true;
      hackatimeUserNotFound = false; // Reset the error state
      hasAttemptedFetch = true; // Mark that we've attempted to fetch
      
      // Calculate start date as project creation date minus 1 week
      const projectCreatedDate = new Date(projInfo.created);
      const oneDayAgo = new Date(projectCreatedDate);
      oneDayAgo.setDate(projectCreatedDate.getDate() - 1);
      const startDate = oneDayAgo.toISOString().split('T')[0]; // YYYY-MM-DD format
      
      console.log('HackaTime start date:', {
        projectCreated: projInfo.created,
        startDate: startDate
      });
      
      // SECURITY: Don't send email from frontend, API uses authenticated user's email
      const response = await fetch('/api/get-hackatime-projects', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ startDate })
      });

      const result = await response.json();
      
      
      // Check for 404 status or userNotFound flag
      if (response.status === 404 || result.userNotFound === true) {
        hackatimeUserNotFound = true;
        hackatimeProjects = [];
        return;
      }
      
      if (result.success && result.data) {
        // Check if projects exist in the data (could be different structure)
        const projects = result.data.data.projects || result.data.data;
        if (projects && Array.isArray(projects)) {
          console.log('HackaTime projects found:', projects.length);
          hackatimeProjects = projects.map(project => ({
            name: project.name,
            hours: Math.round(project.total_seconds / 3600 * 100) / 100 // Convert seconds to hours
          }));
          
          // Restore selected projects from Airtable only if we haven't already done so
          if (!hasRestoredProjects) {
            restoreSelectedProjects();
            hasRestoredProjects = true;
          }
        } else {
          hackatimeProjects = [];
        }
      } else {
        
        // Check if it's a "User not found" error using the new flag
        if (result.userNotFound === true) {
          hackatimeUserNotFound = true;
        }
        
        hackatimeProjects = [];
      }
    } catch (error) {
      
      // Check if it's a "User not found" error in the catch block too
      if (error instanceof Error && error.message && error.message.includes('HTTP error! status: 404') && 
          error.message.includes('"error":"User not found"')) {
        hackatimeUserNotFound = true;
      }
      
      hackatimeProjects = [];
    } finally {
      isLoadingHackatime = false;
    }
  }

  // Restore selected projects from Airtable
  function restoreSelectedProjects() {
    if (!projInfo.hackatimeProjects) return;
    
    // Parse the stored hackatimeProjects string
    try {
      if (projInfo.hackatimeProjects && typeof projInfo.hackatimeProjects === 'string') {
        const storedProjectNames = projInfo.hackatimeProjects.split(', ').filter(name => name.trim());
        selectedHackatimeProjects = new Set(storedProjectNames);
      } else if (Array.isArray(projInfo.hackatimeProjects)) {
        // Handle case where it's already an array
        selectedHackatimeProjects = new Set(projInfo.hackatimeProjects.filter(name => name && name.trim()));
      }
    } catch {
      selectedHackatimeProjects = new Set();
    }
    
    // Update the hours count and hackatimeHours
    updateCurrentHours();
    
    console.log('Restored selected projects:', {
      projects: Array.from(selectedHackatimeProjects),
      hours: currentHackatimeHours,
      hackatimeHours: projInfo.hackatimeHours
    });
  }

  // Update current hours count
  function updateCurrentHours() {
    currentHackatimeHours = calculateSelectedHackatimeHours();
    // Also update the projInfo.hackatimeHours to reflect changes in real-time
    projInfo.hackatimeHours = currentHackatimeHours;
  }

  // Toggle HackaTime project selection
  function toggleHackatimeProject(projectName) {
    if (selectedHackatimeProjects.has(projectName)) {
      selectedHackatimeProjects.delete(projectName);
    } else {
      selectedHackatimeProjects.add(projectName);
    }
    selectedHackatimeProjects = new Set(selectedHackatimeProjects); // Trigger reactivity
    
    // Update hours count immediately
    updateCurrentHours();
  }
  
  // Open roulette spin wheel to continue spinning
  function continueRouletteSpinning() {
    if (milkywaySubmissionClosed) return;
    if (onOpenRouletteSpin) {
      onOpenRouletteSpin(projInfo.id, rouletteProgress());
    }
  }

  // Create flying chips animation
  function createFlyingChips(count) {
    const chipsToCreate = Math.min(count, 10); // Max 10 chips for performance
    const newChips = [];
    for (let i = 0; i < chipsToCreate; i++) {
      newChips.push({
        id: Date.now() + i,
        x: Math.random() * 40 - 20, // Random offset
        y: Math.random() * 20 - 10
      });
    }
    flyingChips = [...flyingChips, ...newChips];
    
    // Remove chips after animation completes
    setTimeout(() => {
      flyingChips = flyingChips.filter(c => !newChips.find(nc => nc.id === c.id));
    }, 1000);
  }
  
  // Claim paint chips for shipped projects (5 per total hour worked)
  async function claimPaintChips() {
    // Calculate pending chips (total hours * 5, minus already claimed)
    const totalChipsEarned = Math.floor(totalDisplayHours() * 5);
    const pendingChips = Math.max(0, totalChipsEarned - (projInfo.paintChipsClaimed || 0));

    if (isClaimingPaintChips || pendingChips <= 0) return;
    
    try {
      isClaimingPaintChips = true;
      paintChipsClaimSuccess = false;
      
      const response = await fetch('/api/claim-paint-chips', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          projectId: projInfo.id,
          paintChips: pendingChips
        })
      });
      
      const result = await response.json();
      
      if (result.success) {
        paintChipsClaimSuccess = true;
        // Update local state
        projInfo.paintChipsClaimed = (projInfo.paintChipsClaimed || 0) + pendingChips;
        
        // Create flying chips animation
        createFlyingChips(pendingChips);
        
        // Notify parent to update paintchips count
        if (onPaintChipsClaimed) {
          onPaintChipsClaimed(pendingChips);
        }
        
        // Hide success message after 3 seconds
        setTimeout(() => {
          paintChipsClaimSuccess = false;
        }, 3000);
      } else {
        console.error('Failed to claim paint chips:', result.error);
      }
    } catch (error) {
      console.error('Error claiming paint chips:', error);
    } finally {
      isClaimingPaintChips = false;
    }
  }

  // Fetch YSWS submission data for this project
  async function fetchYSWSSubmissionData() {
    if (!projInfo.id || projInfo.status !== 'submitted') {
      return;
    }

    try {
      isLoadingSubmission = true;
      submissionError = null;
      
      const response = await fetch(`/api/get-ysws-submission-by-project/${projInfo.id}`);
      
      // 404 is a valid response - it just means no submission found yet
      if (response.status === 404) {
        yswsSubmissionData = null;
        isLoadingSubmission = false;
        return;
      }
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const result = await response.json();
      
      if (result.success && result.data) {
        // Validate and sanitize the data before using it
        yswsSubmissionData = {
          id: String(result.data.id || ''),
          notesToUser: String(result.data.notesToUser || '').substring(0, 1000),
          coinsAwarded: Math.max(0, Number(result.data.coinsAwarded || 0))
        };
      } else {
        // No submission found or error - this is normal for projects without submissions
        yswsSubmissionData = null;
      }
    } catch (error) {
      console.error('Error fetching YSWS submission data:', error);
      submissionError = error instanceof Error ? error.message : 'Unknown error';
      yswsSubmissionData = null;
    } finally {
      isLoadingSubmission = false;
    }
  }

  // Fetch submission data when project is selected and shipped
  // Using derived values to prevent unnecessary re-runs
  $effect(() => {
    // Only fetch if:
    // 1. Project is selected
    // 2. Status is 'submitted'
    // 3. We haven't fetched for this specific project yet
    // 4. We're not currently loading
    if (selected && projectStatus === 'submitted' && projectId !== lastFetchedProjectId && !isLoadingSubmission) {
      lastFetchedProjectId = projectId;
      fetchYSWSSubmissionData();
    }
    
    // Reset submission data if project changes or is no longer submitted
    if (projectId !== lastFetchedProjectId || projectStatus !== 'submitted') {
      yswsSubmissionData = null;
      submissionError = null;
    }
  });


/**
 * Change project layer by delta (+1 or -1)
 * @param {number} delta
 */
async function changeLayer(delta) {
  const newLayer = (projInfo.layer || 0) + delta;
  const oldLayer = projInfo.layer;
  projInfo.layer = newLayer;

  try {
    const response = await fetch('/api/projects', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: projInfo.id,
        updates: { position: `${Math.round(x)},${Math.round(y)},${newLayer}` }
      })
    });

    const result = await response.json();
    if (!result.success) {
      console.error('Failed to update project layer:', result.error);
      projInfo.layer = oldLayer;
    }
  } catch (err) {
    console.error('Error updating project layer:', err);
    projInfo.layer = oldLayer;
  }
}

</script>


<div class="project-egg {selected ? 'selected' : ''} {isIncompleteRoulette() ? 'incomplete-roulette-egg' : ''} {isRoomEditing ? 'editing-mode' : ''} {projInfo.status === 'submitted' ? 'hatched' : ''}" style:--x={x} style:--y={y} style:--z={5000 + (projInfo.layer || 0) * 100 + Math.round(y)} onclick={(e) => e.stopPropagation()}>
<img class="egg-img" src={projInfo.egg} alt="Project egg" />

<button 
  class="egg-svg" 
  onclick={() => { if (onSelect) onSelect(); }} 
  onmousedown={(e) => { if (isRoomEditing && onMouseDown) { e.stopPropagation(); onMouseDown(e); } }}
  aria-label="Toggle project details"
>
  <img src={projInfo.status === 'submitted' ? getCreatureShapeFromCreature(projInfo.egg) : "/projects/egg_shape.svg"} alt="Project shape" />
</button>

{#if selected && isRoomEditing && !readOnly}
  <div class="egg-controls">
    <button class="layer-btn layer-up-btn" onclick={() => changeLayer(1)} title="Move forward" aria-label="Move project forward">⬆️</button>
    <button class="layer-btn layer-down-btn" onclick={() => changeLayer(-1)} title="Move backward" aria-label="Move project backward">⬇️</button>
    <span class="layer-display" aria-live="polite">Layer: {projInfo.layer ?? 0}</span>
  </div>
{/if}

{#if isIncompleteRoulette()}
  <div class="incomplete-badge">!</div>
{/if}

{#if selected && !isRoomEditing}
<div class="project-panels-container" transition:slide={{duration: 200}}>

<!-- Paint Chips Box (separate box above project info, visible after first ship) -->
{#if isProjectShipped && !readOnly}
  {@const totalChipsEarned = Math.floor(totalDisplayHours() * 5)}
  {@const pendingChips = Math.max(0, totalChipsEarned - (projInfo.paintChipsClaimed || 0))}
  <div class="claim-chips-wrapper">
    <Tooltip text="5 paint chips per hour">
      <button 
        class="claim-chips-btn" 
        class:claimed={pendingChips === 0 || paintChipsClaimSuccess}
        onclick={() => claimPaintChips()}
        disabled={isClaimingPaintChips || pendingChips === 0}
      >
        <img src="/paintchip.png" alt="Paint Chips" class="chips-icon" />
        {#if paintChipsClaimSuccess}
          claimed!
        {:else if isClaimingPaintChips}
          claiming...
        {:else if pendingChips > 0}
          claim {pendingChips}
        {:else}
          all claimed ({totalChipsEarned} total)
        {/if}
      </button>
    </Tooltip>
    <!-- Flying chips animation -->
    {#each flyingChips as chip (chip.id)}
      <img 
        src="/paintchip.png" 
        alt="" 
        class="flying-chip"
        style="--offset-x: {chip.x}px; --offset-y: {chip.y}px;"
      />
    {/each}
  </div>
{/if}

<div class="project-info">

  <div class="project-header">
    <div class="project-main-info">
      <div class="project-meta">
        <span
          class="hours-info"
          title={`${projInfo.hackatimeHours || 0} code hours, ${projInfo.approvedArtHours || 0} approved art, ${projInfo.pendingArtHours || 0} pending art`}
        >
          {totalDisplayHours()} total hours
        </span>
        <span class="separator">·</span>
        <button class="prompt-info-link" onclick={() => onShowPromptPopup(projInfo.promptinfo, rouletteProgress())}>{projInfo.promptinfo}</button>
      </div>
      {#if isEditing}
        <input class="project-name" bind:value={projInfo.name} placeholder="your game name..." />
      {:else}
        <div class="project-name-row">
          {#if projInfo.status === 'submitted'}
            <a target="_blank" href={projInfo.shipURL} class="project-name-display">{projInfo.name || 'Untitled Project'}</a>
          {:else}
            <a class="project-name-display">{projInfo.name || 'Untitled Project'}</a>
          {/if}
          {#if displayHasStellarShip}
            <Tooltip text="this is a stellar ship!" position="top">
              <img src="/stellarship.png" alt="Stellar Ship" class="stellar-ship-badge" />
            </Tooltip>
          {/if}
        </div>
      {/if}
    </div>
    {#if isEditing}
      <button class="project-avatar-btn" onclick={selectImage} disabled={isUploadingImage} title="Click to change project image">
        <img class="project-avatar" src={projectImage || "/pfp_placeholder.png"} alt="Project avatar" />
        <div class="replace-img-overlay">
          <span class="replace-img-text">✎ replace</span>
        </div>
        {#if isUploadingImage}
          <div class="upload-overlay">Uploading...</div>
        {/if}
      </button>
    {:else}
      <img class="project-avatar" src={projInfo.projectImage || projInfo.image || "/pfp_placeholder.png"} alt="Project avatar" />
    {/if}
  </div>

  <!-- Hidden file input for image upload -->
  <input 
    id="project-image-input" 
    type="file" 
    accept="image/*" 
    onchange={handleImageSelect}
    style="display: none;"
  />

  {#if isEditing}
    <textarea class="project-desc" bind:value={projInfo.description} placeholder="what's your game about?"></textarea>
    
    <!-- URL Fields -->
    <div class="url-fields">
      <div class="url-field-group">
        <label class="url-label">ship url</label>
        <input class="url-input" bind:value={projInfo.shipURL} placeholder="ship url - eg. itch.io link" type="url" />
      </div>
      <div class="url-field-group">
        <label class="url-label">github url</label>
        <input class="url-input" bind:value={projInfo.githubURL} placeholder="github url for your source code" type="url" />
      </div>
    </div>
    
    <!-- HackaTime Projects Section -->
    <div class="hackatime-section">
      <div class="hackatime-header">
        <h5 class="hackatime-title">hackatime projects</h5>
        <div class="hackatime-total">total: {currentHackatimeHours}h</div>
      </div>
      {#if isLoadingHackatime}
        <div class="hackatime-loading">loading projects...</div>
      {:else if hackatimeUserNotFound}
        <div class="hackatime-empty">no hackatime user found. <button class="hackatime-setup-link" onclick={openHackatimeSetup}>let's set up hackatime!</button></div>
      {:else if hackatimeProjects.length > 0}
        <div class="hackatime-projects-list">
          {#each hackatimeProjects as project}
            <label class="hackatime-project-item">
              <input 
                type="checkbox" 
                checked={selectedHackatimeProjects.has(project.name)}
                onchange={() => toggleHackatimeProject(project.name)}
              />
              <span class="project-name">{project.name}</span>
              <span class="project-hours">{project.hours}h</span>
            </label>
          {/each}
        </div>
      {:else}
        <div class="hackatime-empty">no hackatime projects found for this time. <button class="hackatime-setup-link" onclick={openHackatimeSetup}>start coding!</button></div>
      {/if}
    </div>
  {:else}
    {#if isIncompleteRoulette()}
      <!-- Incomplete roulette project -->
      <div class="incomplete-roulette">
        <p class="incomplete-roulette-title">⚡ Roulette in progress!</p>
        <p class="incomplete-roulette-desc">{readOnly ? 'This project is still being spun...' : 'Click below to spin your wheels'}</p>
        
        <div class="roulette-progress">
          <div class="progress-item {rouletteProgress()?.camera ? 'complete' : ''}">
            {rouletteProgress()?.camera ? '✓ ' : '○ '}Camera{rouletteProgress()?.camera ? `: ${rouletteProgress()?.camera}` : ''}
          </div>
          <div class="progress-item {rouletteProgress()?.gameplay ? 'complete' : ''}">
            {rouletteProgress()?.gameplay ? '✓ ' : '○ '}Gameplay{rouletteProgress()?.gameplay ? `: ${rouletteProgress()?.gameplay}` : ''}
          </div>
          <div class="progress-item {rouletteProgress()?.setting ? 'complete' : ''}">
            {rouletteProgress()?.setting ? '✓ ' : '○ '}Setting{rouletteProgress()?.setting ? `: ${rouletteProgress()?.setting}` : ''}
          </div>
        </div>
        
        {#if !readOnly}
          <button
            class="continue-spinning-btn"
            onclick={continueRouletteSpinning}
            disabled={milkywaySubmissionClosed}
          >
            Continue Spinning
          </button>
        {/if}
      </div>
    {:else if projInfo.promptinfo?.toLowerCase() === 'roulette' && projInfo.addn}
      <!-- Display completed roulette results from addn (immutable) -->
      {#if rouletteProgress()?.camera && rouletteProgress()?.gameplay && rouletteProgress()?.setting}
        <!-- Show user's description first -->
        <p class="project-desc-display">{projInfo.description || 'no description yet... change this!'}</p>
        
        <!-- Then show roulette results from immutable addn -->
        <div class="roulette-results" style="margin-top: 12px;">
          <div class="roulette-result-item">
            <span class="roulette-category">CAMERA:</span>
            <span class="roulette-value">{rouletteProgress()?.camera}</span>
          </div>
          <div class="roulette-result-item">
            <span class="roulette-category">GAMEPLAY:</span>
            <span class="roulette-value">{rouletteProgress()?.gameplay}</span>
          </div>
          <div class="roulette-result-item">
            <span class="roulette-category">SETTING:</span>
            <span class="roulette-value">{rouletteProgress()?.setting}</span>
          </div>
        </div>
      {/if}
    {:else}
      <p class="project-desc-display">{projInfo.description || 'no description yet... change this!'}</p>
      
      <!-- Display URLs if they exist -->
      <!-- {#if projInfo.shipURL || projInfo.githubURL}
        <div class="project-urls">
          {#if projInfo.shipURL}
            <a href={projInfo.shipURL} target="_blank" rel="noopener noreferrer" class="project-url-link">
              🚀 Ship Project
            </a>
          {/if}
          {#if projInfo.githubURL}
            <a href={projInfo.githubURL} target="_blank" rel="noopener noreferrer" class="project-url-link">
              📁 GitHub
            </a>
          {/if}
        </div>
      {/if} -->
    {/if}
    
    <!-- HackaTime warning when no projects are associated with this project (only show if not read-only) -->
    {#if !readOnly && ((!isEditing && (!projInfo.hackatimeProjects || (typeof projInfo.hackatimeProjects === 'string' && projInfo.hackatimeProjects.trim() === '') || (Array.isArray(projInfo.hackatimeProjects) && projInfo.hackatimeProjects.length === 0))) || (isEditing && selectedHackatimeProjects.size === 0))}
      <div class="hackatime-warning">
        <span class="warning-icon">⚠️</span>
        <span class="warning-text">no hackatime projects associated!</span>
      </div>
    {/if}

    <!-- Artlog Hours Section (always visible when selected) -->
    {#if !readOnly}
      {@const codeHours = projInfo.hackatimeHours || 0}
      {@const approvedArtHours = projInfo.approvedArtHours || 0}
      {@const pendingArtHours = projInfo.pendingArtHours || 0}
      {@const totalArtHours = Math.round((approvedArtHours + pendingArtHours) * 100) / 100}
      {@const maxArtHours = Math.floor(((codeHours * 0.3 / 0.7)) * 100) / 100}
      {@const remainingArtHours = Math.max(0, Math.floor((maxArtHours - totalArtHours) * 100) / 100)}
      <div class="artlog-section">
        <div class="artlog-header">
          <h4 class="artlog-title">
            🎨 {totalArtHours} art hours
            <span class="artlog-breakdown">
              ({approvedArtHours} approved, {pendingArtHours} pending)
            </span>
          </h4>
          <button class="view-artlogs-btn" onclick={viewPastArtlogs}>(view past artlogs)</button>
        </div>
        <div class="artlog-cap-info">
          art hours (approved + pending) can be up to 30% of your total project hours.
          you can log up to <strong>{remainingArtHours}</strong> more art hours.
        </div>
      </div>
    {/if}

    <!-- Bet Reward Info Box -->
    {#if !readOnly && unrewardedBetCoins > 0}
      <div class="bet-reward-section">
        <div class="bet-reward-info">
          earn +{unrewardedBetCoins} coins on your next ship, from mimo's bet!
        </div>
      </div>
    {/if}

    <!-- Shipping confirmation (always visible if shipped) -->
    {#if isProjectShipped}
      {@const hasMultipleShipments = (() => {
        // Check if this project has been shipped multiple times
        if (projInfo.hoursShipped) {
          if (Array.isArray(projInfo.hoursShipped)) {
            return projInfo.hoursShipped.length > 1;
          } else if (typeof projInfo.hoursShipped === 'object') {
            return Object.keys(projInfo.hoursShipped).length > 1;
          }
        }
        return false;
      })()}
      <div class="shipping-confirmation">
        <span class="confirmation-icon">{hasMultipleShipments ? '✨' : '🚀'}</span>
        <div class="confirmation-content">
          <div class="confirmation-title">project shipped!</div>
          <div class="confirmation-details">
            you shipped your project at
            {projInfo.hoursShipped ||
              ((projInfo.hackatimeHours || 0) + (projInfo.approvedArtHours || 0)) ||
              0}h
            (code + approved art) logged.
            <br>
            {#if yswsSubmissionData}
              <!-- Show review results if available -->
              {#if yswsSubmissionData.notesToUser || (yswsSubmissionData.coinsAwarded && yswsSubmissionData.coinsAwarded > 0)}
                {#if yswsSubmissionData.notesToUser}
                  <div class="review-notes-inline">
                    <div class="notes-label-inline">reviewer notes:</div>
                    <div class="notes-content-inline">{yswsSubmissionData.notesToUser}</div>
                  </div>
                {/if}
                
                {#if yswsSubmissionData.coinsAwarded && yswsSubmissionData.coinsAwarded > 0}
                  <div class="coins-awarded-inline">
                    <img src="/coin.png" alt="Coins" class="coins-icon" />
                    <span class="coins-text">+{yswsSubmissionData.coinsAwarded} coins awarded!</span>
                  </div>
                {/if}
              {:else}
                <!-- Submission exists but no review results yet -->
                <span class="review-status">your project is under review!</span>
              {/if}
            {:else if isLoadingSubmission}
              <span class="review-status">loading review results...</span>
            {:else}
              <span class="review-status">your project is under review!</span>
            {/if}
          </div>
        </div>
      </div>
    {/if}
  {/if}

  <!-- Only show action buttons if not read-only -->
  {#if !readOnly}
    <div class="project-actions">
      {#if isEditing}
        <div class="edit-actions-left">
          <button class="save-btn" onclick={saveChanges} disabled={isUpdating || milkywaySubmissionClosed}>
            {isUpdating ? 'Saving...' : 'Save'}
          </button>
          <button class="discard-btn" onclick={discardChanges} disabled={isUpdating}>Discard</button>
        </div>
        <div class="edit-actions-right">
          <button
            class="delete-btn"
            onclick={confirmDelete}
            disabled={isUpdating || isDeleting || milkywaySubmissionClosed}
          >Delete project</button>
        </div>
      {:else}
        <button class="edit-btn" onclick={startEdit} disabled={milkywaySubmissionClosed}>Edit details</button>
        <button class="add-hours-btn" onclick={addArtHours} disabled={milkywaySubmissionClosed}>Create artlog</button>
        {@const validation = shipProjectValidation()}
        {@const isReShip = isProjectShipped}
        {#if milkywaySubmissionClosed}
          <Tooltip text="Milkyway project submissions have ended. The shop and review rewards are still available.">
            <button class="ship-btn disabled" disabled>
              {isReShip ? 'Re-ship project ✨' : 'Ship project 💫'}
            </button>
          </Tooltip>
        {:else if validation.canShip}
          <button class="ship-btn" onclick={shipProject}>
            {isReShip ? 'Re-ship project ✨' : 'Ship project 💫'}
          </button>
        {:else}
          {@const tooltipText = validation.hasHoursIssue 
            ? (() => {
                // Handle shippedHours - same logic as validation, take highest value
                let shippedHours = 0;
                if (projInfo.hoursShipped) {
                  if (typeof projInfo.hoursShipped === 'number') {
                    shippedHours = projInfo.hoursShipped;
                  } else if (Array.isArray(projInfo.hoursShipped)) {
                    shippedHours = Math.max(...projInfo.hoursShipped) || 0;
                  } else if (projInfo.hoursShipped && typeof projInfo.hoursShipped === 'object') {
                    const values = Object.values(projInfo.hoursShipped);
                    shippedHours = Math.max(...values) || 0;
                  }
                }
                
                const currentHours =
                  (projInfo.hackatimeHours || 0) + (projInfo.approvedArtHours || 0);
                if (currentHours < 5) {
                  return 'at least 5 hours';
                } else {
                  const hoursNeeded = shippedHours + 5;
                  const hoursMore = hoursNeeded - currentHours;
                  return `${Math.round(hoursMore * 100) / 100} more hours (need ${Math.round(hoursNeeded * 100) / 100} total to re-ship)`;
                }
              })()
            : `You need: ${validation.missingFields.join(', ')} before you can ${isReShip ? 're-ship' : 'ship'}!`
          }
          <Tooltip text={tooltipText}>
            <button class="ship-btn disabled" disabled>
              {isReShip ? 'Re-ship project ✨' : 'Ship project 💫'}
            </button>
          </Tooltip>
        {/if}
      {/if}
    </div>
  {/if}

</div>
</div>
{/if}
</div>

<!-- Delete Confirmation Popup - Outside egg container for proper positioning -->
{#if showDeleteConfirm}
  <div class="delete-confirm-overlay" onclick={cancelDelete}>
    <div class="delete-confirm-popup" onclick={(e) => e.stopPropagation()}>
      <h3>Delete Project</h3>
      <p>Are you sure you want to delete "{projInfo.name || 'Untitled Project'}"? This action cannot be undone.</p>
      <div class="delete-confirm-actions">
        <button class="cancel-delete-btn" onclick={cancelDelete} disabled={isDeleting}>Cancel</button>
        <button class="confirm-delete-btn" onclick={deleteProject} disabled={isDeleting}>
          {isDeleting ? 'Deleting...' : 'Delete'}
        </button>
      </div>
    </div>
  </div>
{/if}

<!-- HackaTime Setup Popup -->
<HackatimeSetupPopup showPopup={showHackatimeSetup} onClose={closeHackatimeSetup} />

<!-- Artlog Success Message - Outside egg container for proper positioning -->
{#if showArtlogSuccess}
  <div class="artlog-success-overlay">
    <div class="artlog-success-message">
      <span class="success-icon">✨</span>
      <span class="success-text">{artlogSuccessMessage}</span>
    </div>
  </div>
{/if}

<!-- Artlog Popup -->
<ArtlogPopup
  bind:show={showArtlogPopup}
  projectId={projInfo.id}
  codeHours={projInfo.hackatimeHours || 0}
  artHours={(projInfo.approvedArtHours || 0) + (projInfo.pendingArtHours || 0)}
  onSuccess={handleArtlogSuccess}
/>

<!-- Artlog List Popup -->
<ArtlogListPopup bind:show={showArtlogListPopup} projectId={projInfo.id} />

<style>

.project-egg {
  height: 8%;
  position: absolute;
  z-index: calc(100 + var(--z));

  display: flex;
  justify-content: center;
  align-items: center;

  transform: translate(calc(var(--x) * 1px), calc(var(--y) * 1px ));
}

.project-egg.selected {
  z-index: calc(1000 + var(--z));
}

.project-egg.editing-mode {
  cursor: grab;
}

.project-egg.editing-mode.selected {
  cursor: grab;
}

.project-egg.editing-mode.selected .egg-img {
  filter: drop-shadow(-1.5px -1.5px 0 var(--orange)) drop-shadow(1.5px -1.5px 0 var(--orange)) drop-shadow(-1.5px 1.5px 0 var(--orange)) drop-shadow(1.5px 1.5px 0 var(--orange));
  pointer-events: none;
}

.egg-img {
  height: 100%;
  position: absolute;

  transition: filter 0.2s;
}

.egg-svg {
  height: 75%;
  position: absolute;
  cursor: pointer;
  background: none;
  border: none;
  padding: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

.project-egg.editing-mode .egg-svg {
  cursor: move;
}

.egg-svg img {
  height: 100%;
  width: auto;
}

.project-egg:has(.egg-svg:hover) .egg-img, .project-egg.selected .egg-img {
  filter: drop-shadow(-1.5px -1.5px 0 var(--orange)) drop-shadow(1.5px -1.5px 0 var(--orange)) drop-shadow(-1.5px 1.5px 0 var(--orange)) drop-shadow(1.5px 1.5px 0 var(--orange));
}

.egg-controls {
  position: absolute;
  top: -40px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
  align-items: center;
  z-index: 2000;
}

.egg-controls .layer-display {
  padding: 4px 8px;
  background: rgba(0,0,0,0.05);
  border-radius: 12px;
  font-size: 0.9em;
  color: var(--orange);
  border: 1px solid rgba(0,0,0,0.06);
}

.egg-controls {
  position: absolute;
  top: -40px;
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  gap: 8px;
  z-index: 2000;
  align-items: center;
}

.layer-btn {
  padding: 6px 10px;
  border: 2px solid var(--orange);
  border-radius: 50px;
  background: var(--yellow);
  color: var(--orange);
  font-family: inherit;
  font-size: 1em;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.12s;
  line-height: 1;
}

.layer-up-btn:hover { background: #4CAF50; border-color: #4CAF50; color: white; }
.layer-down-btn:hover { background: #2196F3; border-color: #2196F3; color: white; }

/* Hatched creature styling - subtle glow to show it's special */
.project-egg.hatched .egg-img {
  filter: drop-shadow(0 0 10px rgba(255, 255, 255, 0.3));
}

.project-info {
  border: 4px solid var(--orange);
  border-radius: 8px;
  background: var(--yellow);
  padding: 12px;
}

.project-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 12px;
}

.project-main-info {
  flex: 1;
}

.project-meta {
  font-size: 0.8em;
  opacity: 0.5;
  margin-bottom: 4px;
}

.hours-info {
  font-weight: normal;
}

.prompt-info-link {
  background: none;
  border: none;
  padding: 0;
  font-size: inherit;
  font-family: inherit;
  color: inherit;
  opacity: 0.5;
  cursor: pointer;
  text-decoration: underline;
  transition: opacity 0.2s;
}

.prompt-info-link:hover {
  opacity: 1;
}



.project-avatar {
  width: 60px;
  height: 60px;
  border-radius: 8px;
  object-fit: cover;
  flex-shrink: 0;
}

.project-avatar-btn {
  position: relative;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  border-radius: 8px;
  transition: all 0.2s;
  flex-shrink: 0;
}

.project-avatar-btn:hover:not(:disabled) {
  transform: scale(1.05);
  filter: brightness(1.1);
}

.project-avatar-btn:disabled {
  cursor: not-allowed;
  opacity: 0.7;
}

.replace-img-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7em;
  font-weight: bold;
  border-radius: 8px;
  opacity: 0;
  transition: opacity 0.2s;
  pointer-events: none;
}

.project-avatar-btn:hover .replace-img-overlay {
  opacity: 1;
}

.replace-img-text {
  /* font-size: 0.8em; */
  font-weight: 500;
  text-align: center;
  
}

.upload-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  color: white;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7em;
  font-weight: bold;
  border-radius: 8px;
  z-index: 10;
}

.project-actions {
  display: flex;
  gap: 8px;
  margin-top: 12px;
  justify-content: space-between;
  align-items: center;
}

.edit-actions-left {
  display: flex;
  gap: 8px;
}

.edit-actions-right {
  display: flex;
  gap: 8px;
}

/* Reset margins for consistent spacing */
p, input, textarea {
  margin: 0;
}

input, textarea {
  background-color: transparent;
  outline: none;
  border: none;
  padding: 0;
  border-bottom: 4px solid transparent;
  font-family: inherit;
  font-weight: normal;
  transition: border-bottom 0.2s;
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
}

input:hover, textarea:hover {
  border-bottom: 4px solid var(--orange);
}

.project-name {
  font-size: 1em;
  font-weight: bold;
  color: black;
  margin-bottom: 4px;
}

.project-desc {
  font-size: 1em;
  line-height: 1.4;
  color: #333;
  min-height: 40px;
  max-height: 120px;
  margin-bottom: 12px;
}

/* URL Fields */
.url-fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
}

.url-field-group {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.url-label {
  font-size: 0.7em;
  color: #666;
  font-weight: normal;
  margin: 0;
  padding: 0;
  opacity: 0.7;
  text-transform: lowercase;
}

.url-input {
  font-size: 1em;
  line-height: 1.4;
  color: #333;
  min-height: 40px;
  max-height: 120px;
  background-color: transparent;
  outline: none;
  border: none;
  padding: 0;
  border-bottom: 4px solid transparent;
  font-family: inherit;
  font-weight: normal;
  transition: border-bottom 0.2s;
  box-sizing: border-box;
  width: 100%;
  resize: vertical;
}

.url-input:hover {
  border-bottom: 4px solid var(--orange);
}

.url-input:focus {
  border-bottom: 4px solid var(--orange);
  outline: none;
}

.project-name-display {
  font-size: 1.2em;
  margin: 0 0 4px 0;
  color: black;
}

.project-desc-display {
  font-size: 1em;
  margin: 0 0 12px 0;
  line-height: 1.4;
  color: #333;
  min-height: 40px;
}



/* Button styles */
.edit-btn, .save-btn, .discard-btn, .delete-btn, .add-hours-btn, .ship-btn {
  padding: 4px 8px;
  border: 2px solid var(--orange);
  border-radius: 4px;
  background: var(--yellow);
  color: var(--orange);
  font-family: inherit;
  font-size: 0.8em;
  font-weight: normal;
  cursor: pointer;
  transition: all 0.2s;
}

.edit-btn:hover, .save-btn:hover, .discard-btn:hover, .add-hours-btn:hover {
  background: var(--orange);
  color: white;
}

.save-btn:disabled, .discard-btn:disabled, .delete-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.discard-btn {
  background: #ff6b6b;
  border-color: #ff6b6b;
  color: white;
}

.discard-btn:hover:not(:disabled) {
  background: #ff5252;
  border-color: #ff5252;
}

.delete-btn {
  background: #dc3545;
  border-color: #dc3545;
  color: white;
}

.delete-btn:hover:not(:disabled) {
  background: #c82333;
  border-color: #c82333;
}

.add-hours-btn {
  background: var(--orange);
  border-color: var(--orange);
  color: white;
}

.add-hours-btn:hover {
  background: #e67e00;
  border-color: #e67e00;
}


.ship-btn {
  background: #7FA9DB;
  border-color: #7FA9DB;
  color: white;
} 

.ship-btn:hover:not(.disabled) {
  background: #5a8bc4;
  border-color: #5a8bc4;
}

/* Disabled button styles */
.add-hours-btn.disabled, .ship-btn.disabled {
  background: #ccc;
  border-color: #ccc;
  color: #999;
  cursor: not-allowed;
  opacity: 0.6;
}

.add-hours-btn.disabled:hover, .ship-btn.disabled:hover {
  background: #ccc;
  border-color: #ccc;
  color: #999;
}


/* HackaTime Projects Section */
.hackatime-section {
  margin: 12px 0;
  padding: 8px;
  border: 2px solid var(--orange);
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.1);
}

.hackatime-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 8px;
}

.hackatime-title {
  margin: 0;
  font-size: 0.9em;
  color: var(--orange);
  font-weight: bold;
}

.hackatime-total {
  font-size: 0.8em;
  color: var(--orange);
  font-weight: bold;
  background: rgba(255, 255, 255, 0.2);
  padding: 2px 6px;
  border-radius: 3px;
}

.hackatime-projects-list {
  max-height: 120px;
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.hackatime-project-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px;
  cursor: pointer;
  border-radius: 2px;
  transition: background-color 0.2s;
}

.hackatime-project-item:hover {
  background: rgba(255, 255, 255, 0.1);
}

.hackatime-project-item input[type="checkbox"] {
  margin: 0;
  width: auto;
  flex-shrink: 0;
}

.hackatime-project-item .project-name {
  flex: 1;
  font-size: 0.8em;
  color: #333;
  font-weight: normal;
}

.hackatime-project-item .project-hours {
  font-size: 0.7em;
  color: var(--orange);
  font-weight: bold;
  flex-shrink: 0;
}

.hackatime-loading, .hackatime-empty {
  font-size: 0.8em;
  color: #666;
  text-align: center;
  padding: 8px;
  font-style: italic;
}

.hackatime-setup-link {
  background: none;
  border: none;
  font-family: inherit;
  font-size: inherit;
  color: inherit;
  font-style: inherit;
  cursor: pointer;
  text-decoration: underline;
  transition: color 0.2s;
  padding: 0;
  margin: 0;
}

.hackatime-setup-link:hover {
  color: var(--orange);
}

/* HackaTime Warning */
.hackatime-warning {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 8px 0;
  padding: 6px 8px;
  background: rgba(255, 193, 7, 0.1);
  border: 1px solid rgba(255, 193, 7, 0.3);
  border-radius: 4px;
  font-size: 0.8em;
}

/* Shipping Confirmation */
.shipping-confirmation {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin: 8px 0;
  padding: 10px 12px;
  background: linear-gradient(135deg, rgba(34, 197, 94, 0.15), rgba(16, 185, 129, 0.1));
  border: 2px solid rgba(34, 197, 94, 0.4);
  border-radius: 8px;
  font-size: 0.85em;
  box-shadow: 0 2px 8px rgba(34, 197, 94, 0.1);
}

.confirmation-icon {
  font-size: 1.2em;
  flex-shrink: 0;
  margin-top: 2px;
}

.confirmation-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.confirmation-title {
  font-weight: bold;
  color: #059669;
  font-size: 0.9em;
}

.confirmation-details {
  color: #047857;
  font-size: 0.8em;
  line-height: 1.3;
}

.review-status {
  font-weight: 600;
  color: #065f46;
}

.warning-icon {
  font-size: 0.9em;
}

.warning-text {
  color: #856404;
  font-weight: 500;
}

/* Delete Confirmation Popup */
.delete-confirm-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  width: 100%;
  height: 100%;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 9999;
}

.delete-confirm-popup {
  background: var(--yellow);
  border: 4px solid var(--orange);
  border-radius: 12px;
  padding: 24px;
  max-width: 450px;
  width: 90%;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
  position: relative;
}

.delete-confirm-popup h3 {
  margin: 0 0 12px 0;
  color: var(--orange);
  font-size: 1.2em;
}

.delete-confirm-popup p {
  margin: 0 0 16px 0;
  color: #333;
  line-height: 1.4;
}

.delete-confirm-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}

.cancel-delete-btn, .confirm-delete-btn {
  padding: 6px 12px;
  border: 2px solid;
  border-radius: 4px;
  font-family: inherit;
  font-size: 0.9em;
  cursor: pointer;
  transition: all 0.2s;
}

.cancel-delete-btn {
  background: var(--yellow);
  border-color: var(--orange);
  color: var(--orange);
}

.cancel-delete-btn:hover:not(:disabled) {
  background: var(--orange);
  color: white;
}

.confirm-delete-btn {
  background: #dc3545;
  border-color: #dc3545;
  color: white;
}

.confirm-delete-btn:hover:not(:disabled) {
  background: #c82333;
  border-color: #c82333;
}

.cancel-delete-btn:disabled, .confirm-delete-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

/* Roulette Results Display */
.roulette-results {
  margin: 12px 0;
  padding: 12px;
  background: rgba(237, 115, 139, 0.1);
  border: 2px solid #ED738B;
  border-radius: 6px;
}

.roulette-result-item {
  display: flex;
  gap: 8px;
  margin: 6px 0;
  align-items: baseline;
}

.roulette-category {
  font-weight: bold;
  color: #ED738B;
  font-size: 0.85em;
  text-transform: uppercase;
  min-width: 90px;
}

.roulette-value {
  color: #333;
  font-size: 1em;
  flex: 1;
}

/* Incomplete Roulette Display */
.incomplete-roulette {
  margin: 12px 0;
  padding: 12px;
  background: rgba(255, 193, 7, 0.1);
  border: 2px solid #FFC107;
  border-radius: 6px;
  text-align: center;
}

.incomplete-roulette-title {
  font-weight: bold;
  color: #856404;
  font-size: 1.1em;
  margin: 0 0 4px 0;
}

.incomplete-roulette-desc {
  color: #856404;
  font-size: 0.85em;
  margin: 0 0 12px 0;
}

.roulette-progress {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin: 12px 0;
}

.progress-item {
  font-size: 0.85em;
  color: #666;
  text-align: left;
  padding: 4px 8px;
  background: rgba(255, 255, 255, 0.5);
  border-radius: 3px;
}

.progress-item.complete {
  color: #28a745;
  font-weight: bold;
}

/* Bet Reward Section */
.bet-reward-section {
  display: flex;
  flex-flow: column;
  align-items: center;
  gap: 6px;
  margin: 8px 0;
  padding: 6px 8px;
  background: rgba(255, 165, 0, 0.1);
  border: 1px solid rgba(255, 165, 0, 0.3);
  border-radius: 4px;
  font-size: 0.8em;
}

.bet-reward-info {
  font-size: 1em;
  color: #856404;
  text-align: center;
  line-height: 1.4;
  margin: 0;
}

/* Artlog Section */
.artlog-section {
  display: flex;
  flex-flow: column;
  align-items: center;
  gap: 6px;
  margin: 8px 0;
  padding: 6px 8px;
  background: rgba(255, 165, 0, 0.1);
  border: 1px solid rgba(255, 165, 0, 0.3);
  border-radius: 4px;
  font-size: 0.8em;
}

.artlog-header {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  width: 100%;
  gap: 6px;
  flex: 1;
}

.artlog-title {
  margin: 0;
  font-size: 1em;
  color: #856404;
  font-weight: 500;
}

.view-artlogs-btn {
  background: none;
  border: none;
  font-family: inherit;
  font-size: inherit;
  color: #856404;
  cursor: pointer;
  text-decoration: underline;
  transition: color 0.2s;
  padding: 0;
  font-weight: 500;
}

.view-artlogs-btn:hover {
  color: var(--orange);
}

/* Artlog Success Message Overlay */
.artlog-success-overlay {
  position: fixed;
  top: 20px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 10000;
  pointer-events: none;
}

.artlog-success-message {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 16px 24px;
  background: linear-gradient(135deg, rgba(34, 197, 94, 0.95), rgba(16, 185, 129, 0.95));
  border: 2px solid rgba(34, 197, 94, 0.8);
  border-radius: 8px;
  font-size: 0.9em;
  box-shadow: 0 4px 16px rgba(34, 197, 94, 0.3);
  min-width: 400px;
}

.artlog-success-message .success-icon {
  flex-shrink: 0;
  font-size: 1.2em;
}

.artlog-success-message .success-text {
  color: white;
  line-height: 1.4;
  white-space: pre-line;
  font-weight: 500;
}

.continue-spinning-btn {
  padding: 8px 16px;
  background: #ED738B;
  color: white;
  border: 2px solid #ED738B;
  border-radius: 4px;
  font-family: inherit;
  font-size: 0.9em;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.2s;
}

.continue-spinning-btn:hover {
  background: #FF698A;
  border-color: #FF698A;
  transform: translateY(-2px);
}

/* Incomplete Roulette Egg Indicator */
.incomplete-roulette-egg .egg-img {
  animation: pulse 2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% {
    filter: drop-shadow(0 0 5px #FFC107) drop-shadow(0 0 10px #FFC107);
  }
  50% {
    filter: drop-shadow(0 0 15px #FFC107) drop-shadow(0 0 25px #FFC107);
  }
}

.incomplete-badge {
  position: absolute;
  top: -10px;
  right: -10px;
  width: 30px;
  height: 30px;
  background: #FFC107;
  color: #000;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: bold;
  font-size: 1.2em;
  border: 3px solid white;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.3);
  z-index: 200;
  animation: bounce-badge 1s ease-in-out infinite;
}

@keyframes bounce-badge {
  0%, 100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px);
  }
}

/* Inline Review Results within Shipping Confirmation */
.review-notes-inline {
  margin: 8px 0;
  padding: 8px;
  background: rgba(255, 255, 255, 0.2);
  border-radius: 4px;
  border-left: 3px solid rgba(255, 255, 255, 0.5);
}

.notes-label-inline {
  font-weight: 600;
  color: #065f46;
  font-size: 0.75em;
  margin-bottom: 4px;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.notes-content-inline {
  color: #047857;
  font-size: 0.8em;
  line-height: 1.4;
  white-space: pre-wrap;
}

.coins-awarded-inline {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 6px 8px;
  background: rgba(255, 255, 255, 0.2);
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 6px;
  font-weight: 600;
}

.coins-awarded-inline .coins-icon {
  height: 1em;
  flex-shrink: 0;
  filter: drop-shadow(-1.5px -1.5px 0 white) drop-shadow(1.5px -1.5px 0 white) drop-shadow(-1.5px 1.5px 0 white) drop-shadow(1.5px 1.5px 0 white) drop-shadow(0 0 3px white);
}

.coins-awarded-inline .coins-text {
  color: #065f46;
  font-size: 0.8em;
}

/* Project Panels Container */
.project-panels-container {
  position: absolute;
  left: calc(100% + 50px);
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  width: 32vw;
  z-index: 1500;
}

/* Paint Chips Box (above project info) */

.chips-icon {
  height: 18px;
  width: auto;
  margin-bottom: -2px;
  margin-left: -2px;
}

.claim-chips-btn {
  padding: 4px 10px;
  background: var(--orange);
  border: none;
  border-radius: 4px;
  color: white;
  font-family: inherit;
  font-size: 0.8em;
  cursor: pointer;
}

.claim-chips-btn:hover:not(:disabled) {
  background: #e67e00;
}

.claim-chips-btn:disabled {
  cursor: not-allowed;
}

.claim-chips-btn.claimed {
  background: #ccc;
  color: #888;
}

/* Flying chips animation */
.claim-chips-wrapper {
  position: relative;
}

.flying-chip {
  position: fixed;
  width: 20px;
  height: 20px;
  pointer-events: none;
  z-index: 99999;
  animation: flyToTopLeft 1s ease-out forwards;
  transform: translate(var(--offset-x), var(--offset-y));
}

@keyframes flyToTopLeft {
  0% {
    opacity: 1;
    transform: translate(var(--offset-x), var(--offset-y)) scale(1);
  }
  100% {
    opacity: 0;
    transform: translate(calc(-80vw + var(--offset-x)), calc(-80vh + var(--offset-y))) scale(0.5);
  }
}

/* Artlog Cap Info */
.artlog-cap-info {
  font-size: 0.75em;
  color: #666;
  margin-top: 4px;
  line-height: 1.3;
}

/* .artlog-cap-info strong {
  color: var(--orange);
} */

/* Stellar Ship Badge */
.project-name-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.stellar-ship-badge {
  width: 20px;
  height: auto;
  cursor: help;
  filter:
    drop-shadow(-1.5px -1.5px 0 white)
    drop-shadow(1.5px -1.5px 0 white)
    drop-shadow(-1.5px 1.5px 0 white)
    drop-shadow(1.5px 1.5px 0 white)
    drop-shadow(0 0 3px white);
}

</style>