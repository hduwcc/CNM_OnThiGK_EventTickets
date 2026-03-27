const { dynamoDbClient, s3Client } = require("../config/aws-config");
const { GetCommand, PutCommand, DeleteCommand, ScanCommand } = require("@aws-sdk/lib-dynamodb");
const { PutObjectCommand, DeleteObjectCommand } = require("@aws-sdk/client-s3");

const TableName = "EventTickets";
const Bucket = "product-management-20032026";

const getAllTickets = async() => {
    const data = await dynamoDbClient.send(new ScanCommand({ TableName }));
    return data.Items || [];
};

const getTicketById = async(ticketId) => {
    const data = await dynamoDbClient.send(new GetCommand({ TableName, Key: { ticketId } }));
    return data.Item || null;
};

const upsertTicket = async(ticketId, body, file) => {
    const { eventName, holderName, category, quantity, pricePerTicket, eventDate, status } = body;

    // 1. Khởi tạo dữ liệu cơ bản (Bỏ sạch validate)
    let ticketData = {
        ticketId: ticketId || Date.now().toString(),
        eventName,
        holderName,
        category,
        quantity: Number(quantity),
        pricePerTicket: Number(pricePerTicket),
        eventDate,
        status,
    };

    // 2. Nếu là cập nhật, lấy dữ liệu cũ đè lên
    if (ticketId) {
        const data = await dynamoDbClient.send(new GetCommand({ TableName, Key: { ticketId } }));
        if (data.Item) {
            ticketData = {...data.Item, ...body };
        }
    }

    // 3. Xử lý File S3
    if (file) {
        const key = `${Date.now()}-${file.originalname}`;
        await s3Client.send(new PutObjectCommand({
            Bucket,
            Body: file.buffer,
            Key: key,
            ContentType: file.mimetype,
        }));

        // Xóa ảnh cũ nếu có (Dùng DeleteObjectCommand chuẩn)
        if (ticketData.imageUrl) {
            const oldKey = ticketData.imageUrl.split("/").pop();
            await s3Client.send(new DeleteObjectCommand({ Bucket, Key: oldKey }));
        }

        ticketData.imageUrl = `https://${Bucket}.s3.amazonaws.com/${key}`;
    }

    // 4. Tính toán đơn giản (Bỏ sạch Discount)
    ticketData.totalAmount = ticketData.quantity * ticketData.pricePerTicket;
    ticketData.finalAmount = ticketData.totalAmount; // Luôn bằng total
    ticketData.isDicount = false; // Luôn false

    await dynamoDbClient.send(new PutCommand({ TableName, Item: ticketData }));
};

const deleteTicketById = async(ticketId) => {
    const data = await dynamoDbClient.send(new GetCommand({ TableName, Key: { ticketId } }));
    if (data.Item && data.Item.imageUrl) {
        const key = data.Item.imageUrl.split("/").pop();
        await s3Client.send(new DeleteObjectCommand({ Bucket, Key: key }));
    }
    await dynamoDbClient.send(new DeleteCommand({ TableName, Key: { ticketId } }));
};

module.exports = { getAllTickets, getTicketById, upsertTicket, deleteTicketById };