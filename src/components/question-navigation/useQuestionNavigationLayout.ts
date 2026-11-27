import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { BUTTON_SIZE, CONTROL_BUTTON_COUNT, GAP } from "./constants";

//
//
//

const EMPTY_RANGE: QuestionNavigationRange = { startIndex: 0, endIndex: -1 };

export interface QuestionNavigationRange {
	startIndex: number;
	endIndex: number;
}

export interface QuestionNavigationVirtualItem {
	index: number;
	offset: number;
}

interface UseQuestionNavigationLayoutProps<T extends { id: number }> {
	hasAddButton: boolean;
	orientation: "vertical" | "horizontal";
	activeQuestionId: number;
	questions: T[];
	buttonSize?: number;
	gap?: number;
}

interface UseQuestionNavigationLayoutReturn {
	canScrollUp: boolean;
	canScrollDown: boolean;
	visibleRange: QuestionNavigationRange;
	virtualItems: QuestionNavigationVirtualItem[];
	totalSize: number;
	containerRef: React.RefObject<HTMLDivElement | null>;
	listRef: React.RefObject<HTMLDivElement | null>;
	handleScrollUp: () => void;
	handleScrollDown: () => void;
	scrollToBottom: () => void;
	getVisibleRange: () => QuestionNavigationRange;
}

//
//
//

/**
 *
 */
const isSameRange = (
	a: QuestionNavigationRange,
	b: QuestionNavigationRange,
): boolean => {
	return a.startIndex === b.startIndex && a.endIndex === b.endIndex;
};

/**
 *
 */
const isRangeCovered = (
	range: QuestionNavigationRange,
	target: QuestionNavigationRange,
): boolean => {
	return (
		range.startIndex <= target.startIndex && range.endIndex >= target.endIndex
	);
};

//
//
//

const useQuestionNavigationLayout = <T extends { id: number }>({
	hasAddButton,
	orientation,
	activeQuestionId,
	questions,
	buttonSize = BUTTON_SIZE,
	gap = GAP,
}: UseQuestionNavigationLayoutProps<T>): UseQuestionNavigationLayoutReturn => {
	const containerRef = useRef<HTMLDivElement>(null);
	const listRef = useRef<HTMLDivElement>(null);

	const [canScrollUp, setCanScrollUp] = useState(false);
	const [canScrollDown, setCanScrollDown] = useState(false);
	const [visibleCount, setVisibleCount] = useState(0);
	const [visibleRange, setVisibleRange] =
		useState<QuestionNavigationRange>(EMPTY_RANGE);
	const [pinnedRange, setPinnedRange] =
		useState<QuestionNavigationRange | null>(null);
	const [listSizeUpdateSignal, setListSizeUpdateSignal] = useState(0);

	const isVertical = orientation === "vertical";

	const controlButtonCount = CONTROL_BUTTON_COUNT + Number(hasAddButton);

	const questionCount = questions.length;
	const itemStride = buttonSize + gap;
	const totalSize = Math.max(questionCount * itemStride - gap, 0);

	/**
	 *
	 */
	const getClientSize = useCallback(
		(element: HTMLElement): number => {
			return isVertical ? element.clientHeight : element.clientWidth;
		},
		[isVertical],
	);

	/**
	 *
	 */
	const getScrollSize = useCallback(
		(element: HTMLElement): number => {
			return isVertical ? element.scrollHeight : element.scrollWidth;
		},
		[isVertical],
	);

	/**
	 *
	 */
	const getScrollPosition = useCallback(
		(element: HTMLElement): number => {
			return isVertical ? element.scrollTop : element.scrollLeft;
		},
		[isVertical],
	);

	/**
	 * Calculate range of questions which are (partially) visible in the list viewport
	 */
	const calcVisibleRange = useCallback(
		(scrollPosition: number, listSize: number): QuestionNavigationRange => {
			const startIndex = Math.floor(scrollPosition / itemStride);
			const endIndex = Math.min(
				Math.ceil((scrollPosition + listSize) / itemStride) - 1,
				questionCount - 1,
			);

			return { startIndex, endIndex };
		},
		[itemStride, questionCount],
	);

	/**
	 * Sync scroll state (can scroll, visible range) with current scroll position of the list
	 */
	const updateScrollState = useCallback(() => {
		const list = listRef.current;

		if (!list) {
			return;
		}

		const listSize = getClientSize(list);
		const scrollPosition = getScrollPosition(list);
		const scrollSize = getScrollSize(list);

		const nextVisibleRange = calcVisibleRange(scrollPosition, listSize);

		setCanScrollUp(scrollPosition > 0);
		setCanScrollDown(listSize + scrollPosition < scrollSize);
		setVisibleRange((prev) =>
			isSameRange(prev, nextVisibleRange) ? prev : nextVisibleRange,
		);
		// Release pinned range once the target range is visible
		setPinnedRange((prev) =>
			prev && isRangeCovered(nextVisibleRange, prev) ? null : prev,
		);
	}, [getClientSize, getScrollPosition, getScrollSize, calcVisibleRange]);

	/**
	 *
	 */
	const handleScrollUp = () => {
		const list = listRef.current;

		if (!list || !canScrollUp) {
			return;
		}

		const listSize = getClientSize(list);
		const scrollAmount = listSize + gap;

		setPinnedRange(null);

		list.scrollBy({
			top: isVertical ? -scrollAmount : 0,
			left: isVertical ? 0 : -scrollAmount,
			behavior: "smooth",
		});
	};

	/**
	 *
	 */
	const handleScrollDown = () => {
		const list = listRef.current;

		if (!list || !canScrollDown) {
			return;
		}

		const listSize = getClientSize(list);
		const scrollAmount = listSize + gap;

		setPinnedRange(null);

		list.scrollBy({
			top: isVertical ? scrollAmount : 0,
			left: isVertical ? 0 : scrollAmount,
			behavior: "smooth",
		});
	};

	/**
	 * Scroll to bottom (show last questions)
	 * @warning This function only used when a new question is added. When question is added, this function called before questionLength is updated
	 */
	const scrollToBottom = () => {
		const list = listRef.current;

		if (!list) {
			return;
		}

		setPinnedRange(null);

		list.scrollTo({
			top: isVertical ? getScrollSize(list) : 0,
			left: isVertical ? 0 : getScrollSize(list),
			behavior: "smooth",
		});
	};

	/**
	 *
	 */
	const getVisibleRange = useCallback(() => {
		const list = listRef.current;

		if (!list) {
			return EMPTY_RANGE;
		}

		return calcVisibleRange(getScrollPosition(list), getClientSize(list));
	}, [calcVisibleRange, getScrollPosition, getClientSize]);

	/**
	 * Questions to be mounted on DOM
	 * - visible range + one page before and after (overscan)
	 * - pinned range (target range of scrolling to the active question)
	 */
	const virtualItems = useMemo(() => {
		const indexes = new Set<number>();

		const addRange = ({ startIndex, endIndex }: QuestionNavigationRange) => {
			const start = Math.max(startIndex, 0);
			const end = Math.min(endIndex, questionCount - 1);

			for (let index = start; index <= end; index++) {
				indexes.add(index);
			}
		};

		addRange({
			startIndex: visibleRange.startIndex - visibleCount,
			endIndex: visibleRange.endIndex + visibleCount,
		});

		if (pinnedRange) {
			addRange(pinnedRange);
		}

		return [...indexes]
			.sort((a, b) => a - b)
			.map((index) => ({ index, offset: index * itemStride }));
	}, [visibleRange, visibleCount, pinnedRange, questionCount, itemStride]);

	//
	// Scroll to active question if it's out of view
	// biome-ignore lint/correctness/useExhaustiveDependencies: prevent calling effect when list size is changed
	useEffect(() => {
		const list = listRef.current;

		if (!list) {
			return;
		}

		const activeQuestionIndex = questions.findIndex(
			(q) => q.id === activeQuestionId,
		);

		if (activeQuestionIndex === -1) {
			return;
		}

		const listSize = getClientSize(list);
		const scrollPosition = getScrollPosition(list);

		if (listSize === 0) {
			return;
		}

		const itemPosition = activeQuestionIndex * itemStride;

		// Check if active question is out of view
		if (
			itemPosition < scrollPosition ||
			itemPosition >= scrollPosition + listSize
		) {
			// Browser clamps scroll position to the max scroll position
			const maxScrollPosition = Math.max(getScrollSize(list) - listSize, 0);
			const targetRange = calcVisibleRange(
				Math.min(itemPosition, maxScrollPosition),
				listSize,
			);

			// Mount target range in advance so that it is not empty while scrolling
			if (
				!isRangeCovered(calcVisibleRange(scrollPosition, listSize), targetRange)
			) {
				setPinnedRange(targetRange);
			}

			list.scrollTo({
				top: isVertical ? itemPosition : 0,
				left: isVertical ? 0 : itemPosition,
				behavior: "smooth",
			});
		}
	}, [
		questions,
		activeQuestionId,
		isVertical,
		listSizeUpdateSignal,
		getClientSize,
		getScrollPosition,
		getScrollSize,
		calcVisibleRange,
	]);

	//
	// Handle question navigation list size if question navigation container size changes
	// Use layout effect to determine visible count before paint
	//
	useLayoutEffect(() => {
		const container = containerRef.current;
		const list = listRef.current;

		if (!container || !list) {
			return;
		}

		const handleListSize = () => {
			list.style.height = "0";
			list.style.width = "0";

			const containerSize = getClientSize(container);

			const availableSize =
				containerSize -
				controlButtonCount * buttonSize -
				controlButtonCount * gap;

			const count = Math.min(
				Math.floor((availableSize + gap) / (buttonSize + gap)),
				questionCount,
			);

			const size = Math.max(count * buttonSize + (count - 1) * gap, 0);

			list.style.height = isVertical ? `${size}px` : "auto";
			list.style.width = !isVertical ? `${size}px` : "auto";

			setVisibleCount(Math.max(count, 0));
			setListSizeUpdateSignal((prev) => prev + 1);
			updateScrollState();
		};

		handleListSize();

		const resizeObserver = new ResizeObserver(() => {
			handleListSize();
		});

		resizeObserver.observe(container);

		return () => {
			resizeObserver.disconnect();
		};
	}, [
		isVertical,
		controlButtonCount,
		questionCount,
		getClientSize,
		buttonSize,
		gap,
		updateScrollState,
	]);

	//
	// Update scroll state when scrolling
	//
	useEffect(() => {
		const list = listRef.current;

		if (!list) {
			return;
		}

		const handleScrollEnd = () => {
			updateScrollState();
			setPinnedRange(null);
		};

		updateScrollState();
		list.addEventListener("scroll", updateScrollState);
		list.addEventListener("scrollend", handleScrollEnd);

		return () => {
			list.removeEventListener("scroll", updateScrollState);
			list.removeEventListener("scrollend", handleScrollEnd);
		};
	}, [updateScrollState]);

	return {
		canScrollUp,
		canScrollDown,
		visibleRange,
		virtualItems,
		totalSize,
		containerRef,
		listRef,
		handleScrollUp,
		handleScrollDown,
		scrollToBottom,
		getVisibleRange,
	};
};

export default useQuestionNavigationLayout;
