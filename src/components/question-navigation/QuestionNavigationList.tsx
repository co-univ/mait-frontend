import { useEffect, useState } from "react";
import type { QuestionNavigationVirtualItem } from "./useQuestionNavigationLayout";

//
//
//

export interface QuestionNavigationButtonRenderProps<T> {
	isActive: boolean;
	isMouseOver?: boolean;
	index: number;
	questions: T[];
	question: T;
	onMouseEnter?: () => void;
	onMouseLeave?: () => void;
}

interface QuestionNavigationListProps<T> {
	activeQuestionId?: number;
	orientation: "vertical" | "horizontal";
	questions: T[];
	virtualItems: QuestionNavigationVirtualItem[];
	totalSize: number;
	buttonSize: number;
	listRef: React.RefObject<HTMLDivElement | null>;
	renderQuestionNavigationButton: (
		props: QuestionNavigationButtonRenderProps<T>,
	) => React.ReactNode;
}

//
//
//

const QuestionNavigationList = <T extends { id: number }>({
	questions,
	activeQuestionId,
	orientation,
	virtualItems,
	totalSize,
	buttonSize,
	listRef,
	renderQuestionNavigationButton,
}: QuestionNavigationListProps<T>) => {
	const [hoveredQuestionId, setHoveredQuestionId] = useState<number | null>(
		null,
	);

	const isVertical = orientation === "vertical";

	//
	// Reset hover state when hovered question is unmounted, because mouseleave is not fired on unmount
	//
	useEffect(() => {
		if (hoveredQuestionId === null) {
			return;
		}

		const isHoveredQuestionMounted = virtualItems.some(
			({ index }) => questions[index]?.id === hoveredQuestionId,
		);

		if (!isHoveredQuestionMounted) {
			setHoveredQuestionId(null);
		}
	}, [hoveredQuestionId, virtualItems, questions]);

	return (
		<div ref={listRef} className="overflow-hidden scrollbar-hide">
			<div
				className="relative"
				style={{
					width: isVertical ? buttonSize : totalSize,
					height: isVertical ? totalSize : buttonSize,
				}}
			>
				{virtualItems.map(({ index, offset }) => {
					const question = questions[index];

					if (!question) {
						return null;
					}

					const isActive =
						activeQuestionId !== undefined && question.id === activeQuestionId;
					const isMouseOver = hoveredQuestionId === question.id;

					return (
						<div
							key={question.id}
							className="absolute"
							style={{
								top: isVertical ? offset : 0,
								left: isVertical ? 0 : offset,
							}}
						>
							{renderQuestionNavigationButton({
								questions,
								question,
								index,
								isActive,
								isMouseOver,
								onMouseEnter: () => setHoveredQuestionId(question.id),
								onMouseLeave: () => setHoveredQuestionId(null),
							})}
						</div>
					);
				})}
			</div>
		</div>
	);
};

export default QuestionNavigationList;
