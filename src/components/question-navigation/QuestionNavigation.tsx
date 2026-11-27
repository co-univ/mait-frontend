import clsx from "clsx";
import {
	ChevronsDown,
	ChevronsLeft,
	ChevronsRight,
	ChevronsUp,
	Plus,
} from "lucide-react";
import { useImperativeHandle } from "react";
import { BUTTON_SIZES, GAPS, type QuestionNavigationSize } from "./constants";
import QuestionNavigationDirectionButton from "./QuestionNavigationDirectionButton";
import QuestionNavigationList, {
	type QuestionNavigationButtonRenderProps,
} from "./QuestionNavigationList";
import useQuestionNavigationLayout, {
	type QuestionNavigationRange,
} from "./useQuestionNavigationLayout";

//
//
//

export interface QuestionNavigationRef {
	scrollUp: () => void;
	scrollDown: () => void;
	scrollToBottom: () => void;
	getVisibleRange: () => QuestionNavigationRange;
}

export interface QuestionNavigationDirectionButtonRenderProps {
	visibleRange: QuestionNavigationRange;
	canScroll: boolean;
	onClick: () => void;
}

interface QuestionNavigationProps<T> {
	ref?: React.Ref<QuestionNavigationRef>;
	hasAddButton?: boolean;
	activeQuestionId?: number;
	orientation?: "vertical" | "horizontal";
	size?: QuestionNavigationSize;
	questions: T[];
	onQuestionAdd?: () => void;
	renderUpButton?: (
		props: QuestionNavigationDirectionButtonRenderProps,
	) => React.ReactNode;
	renderDownButton?: (
		props: QuestionNavigationDirectionButtonRenderProps,
	) => React.ReactNode;
	renderQuestionNavigationButton: (
		props: QuestionNavigationButtonRenderProps<T>,
	) => React.ReactNode;
}

//
//
//

const QuestionNavigation = <T extends { id: number }>({
	ref,
	hasAddButton = false,
	questions,
	activeQuestionId,
	orientation = "vertical",
	size = "default",
	onQuestionAdd,
	renderUpButton,
	renderDownButton,
	renderQuestionNavigationButton,
}: QuestionNavigationProps<T>) => {
	const buttonSize = BUTTON_SIZES[size];
	const gap = GAPS[size];

	const {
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
	} = useQuestionNavigationLayout({
		hasAddButton,
		orientation,
		activeQuestionId: activeQuestionId ?? 0,
		questions,
		buttonSize,
		gap,
	});

	const isVertical = orientation === "vertical";

	/**
	 *
	 */
	const handleQuestionAdd = () => {
		onQuestionAdd?.();
		scrollToBottom();
	};

	/**
	 *
	 */
	const renderDirectionButton = (direction: "up" | "down") => {
		const isUp = direction === "up";

		const directionButtonRenderProps: QuestionNavigationDirectionButtonRenderProps =
			{
				visibleRange,
				canScroll: isUp ? canScrollUp : canScrollDown,
				onClick: isUp ? handleScrollUp : handleScrollDown,
			};

		const renderCustomDirectionButton = isUp
			? renderUpButton
			: renderDownButton;

		if (renderCustomDirectionButton) {
			return renderCustomDirectionButton(directionButtonRenderProps);
		}

		return (
			<QuestionNavigationDirectionButton
				onClick={directionButtonRenderProps.onClick}
				disabled={!directionButtonRenderProps.canScroll}
			>
				{isVertical && isUp && <ChevronsUp />}
				{isVertical && !isUp && <ChevronsDown />}
				{!isVertical && isUp && <ChevronsLeft />}
				{!isVertical && !isUp && <ChevronsRight />}
			</QuestionNavigationDirectionButton>
		);
	};

	/**
	 *
	 */
	const renderAddButton = () => {
		if (hasAddButton && onQuestionAdd) {
			return (
				<button
					type="button"
					onClick={handleQuestionAdd}
					aria-label="Add new question"
					className="flex items-center justify-center rounded-medium1 hover:bg-color-gray-5"
					style={{
						width: buttonSize,
						height: buttonSize,
					}}
				>
					<Plus />
				</button>
			);
		}

		return null;
	};

	//
	//
	//
	useImperativeHandle(ref, () => ({
		scrollUp: handleScrollUp,
		scrollDown: handleScrollDown,
		scrollToBottom,
		getVisibleRange,
	}));

	return (
		<div
			ref={containerRef}
			className={clsx("flex justify-center items-center", {
				"flex-col h-full": isVertical,
				"flex-row w-full": !isVertical,
			})}
			style={{
				gap: `${gap}px`,
			}}
		>
			{renderDirectionButton("up")}

			<QuestionNavigationList
				activeQuestionId={activeQuestionId}
				orientation={orientation}
				questions={questions}
				virtualItems={virtualItems}
				totalSize={totalSize}
				buttonSize={buttonSize}
				listRef={listRef}
				renderQuestionNavigationButton={renderQuestionNavigationButton}
			/>

			{renderAddButton()}

			{renderDirectionButton("down")}
		</div>
	);
};

export default QuestionNavigation;
