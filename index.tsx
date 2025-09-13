
/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/
import {GoogleGenAI} from '@google/genai';
import {jsPDF} from 'jspdf';

// --- DOM Elements ---
const promptInput = document.getElementById('promptInput') as HTMLTextAreaElement;
const generateButton = document.getElementById('generateButton') as HTMLButtonElement;
const storyContainer = document.getElementById('storyContainer') as HTMLDivElement;
const errorMessage = document.getElementById('errorMessage') as HTMLDivElement;
const downloadButton = document.getElementById('downloadButton') as HTMLButtonElement;
const downloadContainer = document.getElementById('downloadContainer') as HTMLDivElement;
const storyLengthSelect = document.getElementById('storyLengthSelect') as HTMLSelectElement;
const artStyleSelect = document.getElementById('artStyleSelect') as HTMLSelectElement;
const authorNameInput = document.getElementById('authorNameInput') as HTMLInputElement;
const coverArtContainer = document.getElementById('coverArtContainer') as HTMLDivElement;
const coverArtImage = document.getElementById('coverArtImage') as HTMLImageElement;
const coverArtLoader = document.getElementById('coverArtLoader') as HTMLDivElement;
const paginationControls = document.getElementById('paginationControls') as HTMLDivElement;
const prevButton = document.getElementById('prevButton') as HTMLButtonElement;
const nextButton = document.getElementById('nextButton') as HTMLButtonElement;
const pageIndicator = document.getElementById('pageIndicator') as HTMLSpanElement;

const ai = new GoogleGenAI({apiKey: process.env.API_KEY});

// --- State Variables ---
let currentStory = '';
let currentCoverArt = ''; // Will store the base64 data URL
let storyPages: string[] = [];
let currentPageIndex = 0;
const WORDS_PER_PAGE = 100;

// --- Functions ---

/**
 * Parses a simple markdown-like format into HTML.
 * - **bold text** -> <strong>bold text</strong>
 * - *italic text* -> <em>italic text</em>
 * - Newlines -> <p> tags
 */
function parseMarkdown(text: string): string {
  let html = text
    // Bold must be processed first
    .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
    // Then italics
    .replace(/\*(.*?)\*/g, '<em>$1</em>')
    .trim();
  
  // Wrap paragraphs in <p> tags
  return html.split('\n\n').map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}


/**
 * Splits a long story into multiple pages, ensuring no page exceeds the word limit
 * and attempting to split at sentence endings for better readability.
 */
function paginateStory(fullStory: string): string[] {
  // Clean up any extra whitespace and split into words
  const words = fullStory.trim().split(/\s+/);

  // If the story is short enough, return it as a single page
  if (words.length <= WORDS_PER_PAGE) {
    return [fullStory];
  }

  const pages: string[] = [];
  let currentWordIndex = 0;

  while (currentWordIndex < words.length) {
    // Determine the maximum possible end point for this page
    const potentialEndIndex = Math.min(currentWordIndex + WORDS_PER_PAGE, words.length);
    let pageEndIndex = potentialEndIndex;

    // If we are not at the end of the story, try to find a better split point (a sentence end)
    if (potentialEndIndex < words.length) {
      // Search backwards from the potential end for a word ending in sentence punctuation
      for (let i = potentialEndIndex - 1; i > currentWordIndex; i--) {
        if (/[.!?]$/.test(words[i])) {
          pageEndIndex = i + 1; // Set the split point to after this word
          break;
        }
      }
    }
    
    // Slice the words for the current page and join them back into a string
    const pageWords = words.slice(currentWordIndex, pageEndIndex);
    pages.push(pageWords.join(' '));
    
    // Update the starting index for the next page
    currentWordIndex = pageEndIndex;
  }

  return pages;
}


/**
 * Renders the current page of the story.
 */
function renderCurrentPage(): void {
  if (storyPages.length === 0) return;

  storyContainer.innerHTML = parseMarkdown(storyPages[currentPageIndex]);
  pageIndicator.textContent = `Page ${currentPageIndex + 1} of ${storyPages.length}`;
  
  prevButton.disabled = currentPageIndex === 0;
  nextButton.disabled = currentPageIndex === storyPages.length - 1;

  paginationControls.style.display = storyPages.length > 1 ? 'flex' : 'none';
}

/**
 * Clears all generated content from the UI.
 */
function resetUI(): void {
  errorMessage.textContent = '';
  storyContainer.innerHTML = '';
  downloadContainer.style.display = 'none';
  paginationControls.style.display = 'none';
  coverArtContainer.style.display = 'none';
  coverArtImage.style.display = 'none';
  coverArtLoader.style.display = 'none';
  currentStory = '';
  currentCoverArt = '';
  storyPages = [];
  currentPageIndex = 0;
}

/**
 * Handles the main generation process.
 */
async function handleGenerateClick(): Promise<void> {
  const promptText = promptInput.value.trim();
  if (!promptText) {
    errorMessage.textContent = 'Please enter a prompt for your story.';
    return;
  }
  
  resetUI();
  errorMessage.textContent = 'Writing your story and painting your cover art...';
  generateButton.disabled = true;
  coverArtContainer.style.display = 'flex';
  coverArtLoader.style.display = 'block';

  const storyLength = storyLengthSelect.value;
  const artStyle = artStyleSelect.value;
  
  const storyPrompt = `You are a creative and fun storyteller for kids and young adults (ages 5-20). Write an engaging story based on the following idea: "${promptText}". The story should be approximately ${storyLength} words long. Please format the story with simple markdown: use double asterisks to **bold** key names or for emphasis (e.g., **Finn** the fox), single asterisks for *italicized thoughts*, and use double newlines to separate paragraphs.`;
  const imagePrompt = `Create a children's storybook cover art in a ${artStyle} style. The illustration should be about: "${promptText}". It should be vibrant, whimsical, and inviting for kids.`;

  try {
    const [storyResult, imageResult] = await Promise.allSettled([
      // Story Generation
      ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: storyPrompt,
      }),
      // Image Generation
      ai.models.generateImages({
        model: 'imagen-4.0-generate-001',
        prompt: imagePrompt,
        config: { numberOfImages: 1 },
      }),
    ]);
    
    errorMessage.textContent = ''; // Clear loading message

    // Process story result
    if (storyResult.status === 'fulfilled' && storyResult.value.text) {
      currentStory = storyResult.value.text;
      storyPages = paginateStory(currentStory);
      currentPageIndex = 0;
      renderCurrentPage();
      downloadContainer.style.display = 'block';
    } else {
      storyContainer.textContent = 'Could not generate a story from your prompt. Please try again.';
      if (storyResult.status === 'rejected') {
        console.error('Story generation failed:', storyResult.reason);
      }
    }
    
    // Process image result
    if (imageResult.status === 'fulfilled' && imageResult.value.generatedImages?.[0]) {
      const base64Image = imageResult.value.generatedImages[0].image.imageBytes;
      currentCoverArt = `data:image/png;base64,${base64Image}`;
      coverArtImage.src = currentCoverArt;
      coverArtImage.style.display = 'block';
      coverArtContainer.style.display = 'flex';
    } else {
      coverArtContainer.style.display = 'none';
      if (imageResult.status === 'rejected') {
        console.error('Image generation failed:', imageResult.reason);
      }
    }

  } catch (error: unknown) {
    console.error('Error during generation:', error);
    const detailedError = (error as Error)?.message || 'An unknown error occurred';
    errorMessage.textContent = `An error occurred: ${detailedError}`;
    resetUI();
  } finally {
    generateButton.disabled = false;
    coverArtLoader.style.display = 'none';
  }
}

// --- Event Listeners ---

generateButton.addEventListener('click', handleGenerateClick);

downloadButton.addEventListener('click', () => {
  if (!currentStory || storyPages.length === 0) return;

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const storyTitle = promptInput.value.trim().split(' ').slice(0, 5).join(' ') || 'My Magical Story';
  const authorName = authorNameInput.value.trim() || 'An Anonymous Storyteller';
  const sanitizedTitle = storyTitle.toLowerCase().replace(/[^a-z0-9]/g, '-').substring(0, 50);

  // --- Page 1: Cover Art and Title ---
  doc.setPage(1);
  if (currentCoverArt) {
    try {
      const imgProps = doc.getImageProperties(currentCoverArt);
      const margin = 15;
      const pageWidth = doc.internal.pageSize.getWidth();
      const availableWidth = pageWidth - (margin * 2);
      const imgHeight = (imgProps.height * availableWidth) / imgProps.width;
      const yPos = 20;

      doc.addImage(currentCoverArt, 'PNG', margin, yPos, availableWidth, imgHeight);

      doc.setFont('Helvetica', 'bold');
      doc.setFontSize(24);
      doc.text(storyTitle, pageWidth / 2, yPos + imgHeight + 20, { align: 'center' });

      doc.setFont('Helvetica', 'normal');
      doc.setFontSize(16);
      doc.text(`by ${authorName}`, pageWidth / 2, yPos + imgHeight + 30, { align: 'center' });
    } catch(e) {
      console.error("Error adding image to PDF:", e);
    }
  } else {
    // Fallback title page if no cover art
    doc.setFont('Helvetica', 'bold');
    doc.setFontSize(32);
    doc.text(storyTitle, doc.internal.pageSize.getWidth() / 2, 100, { align: 'center' });
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(20);
    doc.text(`by ${authorName}`, doc.internal.pageSize.getWidth() / 2, 120, { align: 'center' });
  }

  // --- Subsequent pages: Story Content ---
  const pageMargin = 20;
  const textWidth = doc.internal.pageSize.getWidth() - (pageMargin * 2);
  const pageHeight = doc.internal.pageSize.getHeight();
  const topMargin = 40; // Generous top margin in mm
  const baseFontSize = 12;

  // Use a classic, readable serif font for the story
  doc.setFont('Times-Roman', 'normal');
  doc.setFontSize(baseFontSize);
  // Calculate line height for good readability (approx 1.8x font size)
  const lineSpacing = baseFontSize * 1.8 * 0.352; // 0.352 is pt to mm conversion

  storyPages.forEach((pageText) => {
    doc.addPage();

    // Clean markdown for PDF output
    const cleanText = pageText
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/<br>/g, '\n');

    const lines = doc.splitTextToSize(cleanText, textWidth);
    let cursorY = topMargin;

    // Render each line manually to control spacing and layout
    lines.forEach((line: string) => {
      // Safeguard against page overflow
      if (cursorY > pageHeight - pageMargin) {
        doc.addPage();
        cursorY = topMargin;
      }
      doc.text(line, pageMargin, cursorY);
      cursorY += lineSpacing; // Move cursor down for the next line
    });
  });


  // --- Add Page Numbers to all pages except the cover ---
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 2; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFont('Helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(`Page ${i - 1}`, doc.internal.pageSize.getWidth() / 2, pageHeight - 10, { align: 'center' });
  }
  
  doc.save(`${sanitizedTitle}.pdf`);
});


prevButton.addEventListener('click', () => {
  if (currentPageIndex > 0) {
    currentPageIndex--;
    renderCurrentPage();
  }
});

nextButton.addEventListener('click', () => {
  if (currentPageIndex < storyPages.length - 1) {
    currentPageIndex++;
    renderCurrentPage();
  }
});
